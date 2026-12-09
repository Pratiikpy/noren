"use client";

// Where a quick-edit key lives in this browser: IndexedDB, sealed with an
// AES-GCM key that WebCrypto keeps non-extractable. Non-extractable means
// page script cannot read the wrapping key out; it is not a defence against
// someone who copies the browser profile, because the browser stores that
// key in the same profile. The protection that holds in every case is on
// chain: the session key can only publish to this owner's home realm and
// spend at most 0.5 GNOT a day, and it expires (ADR-10, ADR-20, S-9).
//
// Each owner has an active slot and a pending slot per chain. A new key waits
// in the pending slot until Adena confirms the session, so a cancelled or
// failed approval never touches the key that is already working.

import { config } from "./config";

export type StoredSession = {
  id: string;
  master: string;
  homePath: string;
  address: string;
  /** The session key as the chain takes it: a protobuf PubKeySecp256k1, base64. */
  pubKey: string;
  expiresAt: number;
  iv: Uint8Array;
  sealed: ArrayBuffer;
};

const DB = "noren";
const STORE = "sessions";
const WRAP_KEY_ID = "__wrap";

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/**
 * The browser's wrapping key, made once. Two tabs making it at the same time
 * both use add(), so the second fails and reads the first one's key instead
 * of overwriting it.
 */
async function wrapKey(): Promise<CryptoKey> {
  const have = await idbDo<CryptoKey | undefined>("readonly", (s) => s.get(WRAP_KEY_ID));
  if (have) return have;
  const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  try {
    await idbDo("readwrite", (s) => s.add(key, WRAP_KEY_ID));
    return key;
  } catch {
    const winner = await idbDo<CryptoKey | undefined>("readonly", (s) => s.get(WRAP_KEY_ID));
    if (!winner) throw new Error("couldn't store the browser key");
    return winner;
  }
}

function slotId(master: string, slot: "active" | "pending"): string {
  return `${config.chainId}|${master}${slot === "pending" ? "|pending" : ""}`;
}

export async function readSlot(master: string, slot: "active" | "pending" = "active"): Promise<StoredSession | null> {
  return (await idbDo<StoredSession | undefined>("readonly", (s) => s.get(slotId(master, slot)))) ?? null;
}

export async function clearSlot(master: string, slot: "active" | "pending" = "active"): Promise<void> {
  await idbDo("readwrite", (s) => s.delete(slotId(master, slot)));
}

/** Seals a private key into master's pending slot. The caller zeroes priv. */
export async function sealPending(
  master: string,
  priv: Uint8Array,
  meta: Pick<StoredSession, "homePath" | "address" | "pubKey" | "expiresAt">,
): Promise<void> {
  const id = slotId(master, "pending");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(`${config.chainId}|${master}`) }, await wrapKey(), priv as BufferSource);
  const row: StoredSession = { id, master, ...meta, iv, sealed };
  await idbDo("readwrite", (s) => s.put(row, id));
}

/** Makes the pending key the active one, once the chain has its session. */
export async function promotePending(master: string): Promise<void> {
  const pending = await readSlot(master, "pending");
  if (!pending) return;
  const id = slotId(master, "active");
  await idbDo("readwrite", (s) => s.put({ ...pending, id }, id));
  await clearSlot(master, "pending");
}

/** The raw private key, for one signing; the caller zeroes it after. */
export async function unseal(row: StoredSession): Promise<Uint8Array> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: row.iv as BufferSource, additionalData: new TextEncoder().encode(`${config.chainId}|${row.master}`) },
    await wrapKey(),
    row.sealed,
  );
  return new Uint8Array(plain);
}
