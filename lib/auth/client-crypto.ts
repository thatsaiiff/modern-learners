"use client";

let cachedPublicKey: CryptoKey | null = null;

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, "")
    .replace(/-----END PUBLIC KEY-----/g, "")
    .replace(/\s+/g, "");
  const binary = window.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

async function fetchImportPublicKey(keyEndpoint: string): Promise<CryptoKey> {
  if (!window.crypto?.subtle) {
    throw new Error("Secure browser encryption requires HTTPS.");
  }

  const res = await fetch(keyEndpoint, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok || !data?.publicKey) {
    throw new Error("Could not retrieve server encryption key.");
  }

  const spki = pemToArrayBuffer(data.publicKey);
  const key = await window.crypto.subtle.importKey(
    "spki",
    spki,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );
  cachedPublicKey = key;
  return key;
}

/**
 * Encrypts sensitive credentials client-side with the server's RSA-OAEP-256 public key
 * so plaintext passwords and PINs never appear in network request bodies.
 */
export async function encryptCredentialsPayload(
  payload: Record<string, unknown>,
  keyEndpoint = "/api/auth/student/login"
): Promise<{ encryptedPayload: string; algorithm: "RSA-OAEP-256" }> {
  const key = cachedPublicKey ?? (await fetchImportPublicKey(keyEndpoint));
  const nonce =
    typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const encoded = new TextEncoder().encode(
    JSON.stringify({
      ...payload,
      ts: Date.now(),
      nonce,
    })
  );

  try {
    const encrypted = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, key, encoded);
    return {
      encryptedPayload: arrayBufferToBase64(encrypted),
      algorithm: "RSA-OAEP-256",
    };
  } catch {
    // Key may have rotated on server; refresh once cleanly
    cachedPublicKey = null;
    const freshKey = await fetchImportPublicKey(keyEndpoint);
    const encrypted = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, freshKey, encoded);
    return {
      encryptedPayload: arrayBufferToBase64(encrypted),
      algorithm: "RSA-OAEP-256",
    };
  }
}
