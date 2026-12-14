import crypto from "crypto";

/**
 * AI-01F — Document storage boundary for handwritten subjective submissions.
 *
 * BLOB-DURABLE STORAGE MIGRATION
 * The backing store is now a PRIVATE Vercel Blob store instead of the local
 * private Vercel Blob store instead of the previous local-filesystem backend.
 * Handwritten exam work must survive a
 * Vercel redeploy, a function restart, an instance replacement, and being
 * served from more than one application instance — none of which local disk can
 * guarantee. Metadata and provenance remain in Neon; only the binary moved.
 *
 * PRESERVED DELIBERATELY
 * - The static `DocumentStorageService` interface is unchanged, so every existing
 *   call site keeps working and there is still exactly ONE storage abstraction.
 * - Magic-byte sniffing and `validateFile` are untouched. No validation was
 *   weakened for the migration.
 * - `getDocumentPath` keeps its name and its traversal guard. It now returns the
 *   validated Blob *pathname* rather than a filesystem path, so the existing
 *   traversal test still guards a real property.
 * - Every stored object is written with `access: 'private'`. No public URL is
 *   ever produced for a handwritten document. Privacy is enforced by this
 *   service AND by the application authorization layer; private storage is not
 *   treated as a substitute for authorization.
 *
 * CREDENTIALS
 * `BLOB_READ_WRITE_TOKEN` is required for local development and any non-Vercel
 * runtime. Inside a Vercel deployment the SDK resolves credentials itself from
 * the runtime's OIDC token, so no token is required there. The token is read
 * from the environment only, is never logged, and is never embedded in a key.
 *
 * @vercel/blob is imported lazily so that (a) unit tests can substitute a mock
 * without the real SDK reaching for a token, and (b) merely importing this
 * module never throws on a machine with no Blob configuration.
 */

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const ALLOWED_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

/** Store prefix, so handwritten objects are identifiable and separable. */
const STORAGE_PREFIX = "handwritten";

const MAGIC_BYTES: Record<string, number[]> = {
  "application/pdf": [0x25, 0x50, 0x44, 0x46],
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
};

/**
 * Server-side extension for each sniffed MIME type.
 *
 * The file extension is derived from the DETECTED type, never from the client's
 * filename, so a client cannot influence the storage key at all.
 */
const MIME_EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
};

/** Token for local / non-Vercel runtimes. Undefined inside Vercel. */
function blobToken(): string | undefined {
  return process.env.BLOB_READ_WRITE_TOKEN || undefined;
}

export class DocumentStorageService {
  static detectMimeType(buffer: Buffer): string | null {
    for (const [mime, signature] of Object.entries(MAGIC_BYTES)) {
      if (
        buffer.length >= signature.length &&
        signature.every((byte, index) => buffer[index] === byte)
      ) {
        return mime;
      }
    }
    // RIFF....WEBP
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
    // ISO BMFF ....ftypavif / ....ftypavis
    if (
      buffer.length >= 12 &&
      buffer.subarray(4, 8).toString("ascii") === "ftyp"
    ) {
      const brand = buffer.subarray(8, 12).toString("ascii");
      if (brand === "avif" || brand === "avis") {
        return "image/avif";
      }
    }
    return null;
  }

  static validateFile(buffer: Buffer, claimedMimeType: string): boolean {
    if (!buffer.length || buffer.length > MAX_FILE_SIZE) return false;
    const detected = this.detectMimeType(buffer);
    return detected === claimedMimeType;
  }

  static countPdfPages(buffer: Buffer): number {
    const text = buffer.toString("latin1");
    const pages = (text.match(/\/Type\s*\/Page\b/g) || []).length;
    return pages > 0 ? pages : 1;
  }

  /**
   * Server-generated, opaque, path-safe object key.
   *
   * Shape: `handwritten/<studentId>/<attemptId>/<uuid>.<ext>`
   *
   * The UUID is generated server-side, so keys are neither predictable nor
   * sequential. The extension comes from the sniffed MIME type rather than the
   * uploaded filename, so no part of the key is client-controlled.
   */
  static generateStorageKey(studentId: string, attemptId: string, mimeType: string): string {
    const ext = MIME_EXTENSIONS[mimeType];
    if (!ext) {
      throw new Error("Unsupported document type - cannot derive a storage key.");
    }
    return `${STORAGE_PREFIX}/${studentId}/${attemptId}/${crypto.randomUUID()}.${ext}`;
  }

  /**
   * Validates and normalises an object key.
   *
   * Kept under its historical name so existing guards and tests remain in force,
   * but the returned value is now a Blob pathname rather than a filesystem path.
   * A key that could escape the store root is still rejected outright, and a key
   * is additionally required to sit inside the handwritten prefix so one
   * submission can never address another store's object.
   */
  static getDocumentPath(storageKey: string): string {
    const root = `${STORAGE_PREFIX}/`;
    if (typeof storageKey !== "string" || !storageKey.startsWith(root)) {
      throw new Error("Invalid storage path - potential traversal attempt.");
    }
    if (
      storageKey.includes("..") ||
      storageKey.includes("\\") ||
      storageKey.startsWith("/") ||
      storageKey.includes("//")
    ) {
      throw new Error("Invalid storage path - potential traversal attempt.");
    }
    return storageKey;
  }

  /** Stores the original bytes as a PRIVATE blob. Returns the storage key. */
  static async saveDocument(
    buffer: Buffer,
    storageKey: string,
    mimeType?: string
  ): Promise<string> {
    const pathname = this.getDocumentPath(storageKey);
    const { put } = await import("@vercel/blob");

    await put(pathname, buffer, {
      access: "private",
      // The key already carries a server-generated UUID; a random suffix would
      // make the stored pathname diverge from the key recorded in Neon.
      addRandomSuffix: false,
      ...(mimeType ? { contentType: mimeType } : {}),
      ...(blobToken() ? { token: blobToken() } : {}),
    });

    return storageKey;
  }

  /**
   * Reads the original bytes back as a Buffer.
   *
   * The authenticated read primitive for a private blob. Replaces the previous
   * `getDocumentPath()` + `fs.readFile()` pair at every call site, so callers
   * never handle storage internals or build filesystem paths.
   *
   * Returns `null` when the object does not exist, so callers can map a missing
   * object onto their own 404 rather than surfacing a storage error string.
   */
  static async readDocument(storageKey: string): Promise<Buffer | null> {
    const pathname = this.getDocumentPath(storageKey);
    const { get, BlobNotFoundError } = await import("@vercel/blob");

    let result: Awaited<ReturnType<typeof get>>;
    try {
      result = await get(pathname, {
        access: "private",
        ...(blobToken() ? { token: blobToken() } : {}),
      });
    } catch (error) {
      if (error instanceof BlobNotFoundError) return null;
      throw error;
    }

    if (!result || result.statusCode !== 200 || !result.stream) return null;

    const chunks: Buffer[] = [];
    const reader = result.stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }

  static async preprocess(
    buffer: Buffer,
    mimeType: string,
    documentKey: string
  ): Promise<{ pageCount: number; pages: string[]; thumbnail: string }> {
    const pageCount = mimeType === "application/pdf" ? this.countPdfPages(buffer) : 1;
    const pages: string[] = [];
    for (let index = 0; index < pageCount; index++) {
      pages.push(documentKey); // Stubs for page assets
    }
    return { pageCount, pages, thumbnail: documentKey };
  }

  /** Best-effort cleanup. Never throws, so a failed delete cannot mask the original error. */
  static async removeDocument(storageKey: string): Promise<void> {
    let pathname: string;
    try {
      pathname = this.getDocumentPath(storageKey);
    } catch {
      return;
    }
    try {
      const { del } = await import("@vercel/blob");
      await del(pathname, blobToken() ? { token: blobToken() } : undefined);
    } catch {
      // Swallowed deliberately: this runs on cleanup paths, where masking the
      // real failure would be worse than leaving an object for reconciliation.
    }
  }
}
