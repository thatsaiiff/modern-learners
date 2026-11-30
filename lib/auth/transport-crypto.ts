import crypto from "node:crypto";

export const TRANSPORT_ALGORITHM = "RSA-OAEP-256" as const;
const MAX_PAYLOAD_AGE_MS = 5 * 60 * 1000;
export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
} as const;

export class TransportDecryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransportDecryptionError";
  }
}

interface TransportKeyPair {
  publicKey: string;
  privateKey: string;
}

declare global {
  var __mlAuthTransportKeys: TransportKeyPair | undefined;
}

function decodeKeyFromEnv(b64Value: string | undefined, rawValue: string | undefined): string | null {
  if (b64Value && b64Value.trim()) {
    try {
      const decoded = Buffer.from(b64Value.trim(), "base64").toString("utf8").trim();
      if (decoded.includes("BEGIN ")) return decoded;
    } catch {
      // Ignore malformed base64 and check fallback
    }
  }
  if (rawValue && rawValue.trim()) {
    const normalized = rawValue.replace(/\\n/g, "\n").trim();
    if (normalized.includes("BEGIN ")) return normalized;
  }
  return null;
}

function getKeyPair(): TransportKeyPair {
  const envPublic = decodeKeyFromEnv(
    process.env.AUTH_RSA_PUBLIC_KEY_B64,
    process.env.AUTH_RSA_PUBLIC_KEY
  );
  const envPrivate = decodeKeyFromEnv(
    process.env.AUTH_RSA_PRIVATE_KEY_B64,
    process.env.AUTH_RSA_PRIVATE_KEY
  );

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate };
  }

  if (!globalThis.__mlAuthTransportKeys) {
    const generated = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });
    globalThis.__mlAuthTransportKeys = {
      publicKey: generated.publicKey,
      privateKey: generated.privateKey,
    };
  }

  return globalThis.__mlAuthTransportKeys;
}

export function getTransportPublicKey(): {
  publicKey: string;
  algorithm: typeof TRANSPORT_ALGORITHM;
} {
  const { publicKey } = getKeyPair();
  return { publicKey, algorithm: TRANSPORT_ALGORITHM };
}

export function encryptTransportPayloadForTest(payload: Record<string, unknown>): string {
  const { publicKey } = getKeyPair();
  const data = Buffer.from(
    JSON.stringify({
      ts: Date.now(),
      nonce: crypto.randomBytes(8).toString("hex"),
      ...payload,
    }),
    "utf8"
  );
  const encrypted = crypto.publicEncrypt(
    {
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    data
  );
  return encrypted.toString("base64");
}

export function decryptTransportPayload<T extends Record<string, unknown>>(
  encryptedPayloadB64: string,
  maxAgeMs = MAX_PAYLOAD_AGE_MS
): T {
  if (!encryptedPayloadB64 || typeof encryptedPayloadB64 !== "string") {
    throw new TransportDecryptionError("Missing encrypted credentials payload.");
  }

  const { privateKey } = getKeyPair();
  let plaintext: Buffer;
  try {
    const ciphertext = Buffer.from(encryptedPayloadB64.trim(), "base64");
    plaintext = crypto.privateDecrypt(
      {
        key: privateKey,
        padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha256",
      },
      ciphertext
    );
  } catch {
    throw new TransportDecryptionError("Unable to decrypt credentials payload.");
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(plaintext.toString("utf8")) as Record<string, unknown>;
  } catch {
    throw new TransportDecryptionError("Malformed decrypted credentials payload.");
  }

  const ts = typeof parsed.ts === "number" ? parsed.ts : 0;
  const now = Date.now();
  if (!ts || now - ts > maxAgeMs || ts - now > 60_000) {
    throw new TransportDecryptionError("Encrypted login payload has expired. Please retry.");
  }

  return parsed as T;
}

/**
 * Extracts credentials from an RSA-OAEP-256 encrypted transport envelope when
 * present, or returns plain JSON credentials unchanged for internal callers/tests.
 */
export function unwrapTransportCredentials<T extends Record<string, unknown>>(
  rawBody: unknown
): T {
  if (rawBody && typeof rawBody === "object" && "encryptedPayload" in rawBody) {
    const candidate = rawBody as { encryptedPayload?: unknown; algorithm?: unknown };
    if (
      typeof candidate.encryptedPayload === "string" &&
      candidate.encryptedPayload.length >= 16 &&
      (candidate.algorithm === undefined || candidate.algorithm === TRANSPORT_ALGORITHM)
    ) {
      return decryptTransportPayload<T>(candidate.encryptedPayload);
    }
  }
  return rawBody as T;
}
