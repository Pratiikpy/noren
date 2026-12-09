// The secret half of a paid link. The URL never goes on chain:
//   - the hub stores secretHash = SHA-256(salt ‖ id ‖ url) in hex, so a guessed
//     URL cannot be confirmed from the chain without the salt (SECURITY S-17);
//   - the unlock service stores the URL encrypted with AES-256-GCM under a
//     server key and finds it again by that hash. The salt is used once, to
//     make the hash, and is not kept: kept beside the hash, it would let anyone
//     holding a copy of the database file test guessed URLs.
// Pure (node:crypto only), so it is unit-tested.

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type Sealed = { iv: string; ciphertext: string; tag: string };

export function newSalt(): string {
  return randomBytes(32).toString("hex");
}

/** The value the hub stores for a link: 64 lowercase hex characters. */
export function secretHash(salt: string, id: string, url: string): string {
  return createHash("sha256").update(`${salt}\n${id}\n${url}`, "utf8").digest("hex");
}

/** Parses the server key: 32 bytes, base64. */
export function parseKey(b64: string | undefined): Buffer | null {
  if (!b64) return null;
  const key = Buffer.from(b64, "base64");
  // A key with fewer than 16 distinct byte values was not generated randomly.
  return key.length === 32 && new Set(key).size >= 16 ? key : null;
}

export function seal(key: Buffer, url: string, aad: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(url, "utf8"), cipher.final()]);
  return { iv: iv.toString("base64"), ciphertext: ciphertext.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
}

/** Decrypts; throws if the data, its binding (aad) or the key do not match. */
export function open(key: Buffer, s: Sealed, aad: string): string {
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(s.iv, "base64"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(s.tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(s.ciphertext, "base64")), decipher.final()]).toString("utf8");
}
