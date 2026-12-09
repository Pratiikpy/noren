// The browser side of paid links: ask the Noren server for a challenge, sign
// it in Adena (a signature, not a transaction: it moves no funds), and send
// the proof. See src/server/unlock.ts for what the server checks.

import { signProof, WalletError } from "./adena";
import { checkLine, checkUrl, gnot, HUB, LIMITS, parseGnot } from "./gno";

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The Noren server answered ${res.status}.`);
  return json;
}

async function proveFor(purpose: "set-link" | "reveal", signer: string, page: string, link: string) {
  const { text } = await post<{ text: string }>("/api/challenge", { purpose, page, link });
  const why = purpose === "reveal" ? "Open a paid link on Noren" : "Store a paid link's address on Noren";
  try {
    return await signProof(signer, text, why);
  } catch (e) {
    throw e instanceof WalletError ? e : new Error("Adena did not sign.");
  }
}

/** The owner stores a link's URL; returns the hash for SetPaidLink. */
export async function storePaidLink(owner: string, link: string, url: string): Promise<string> {
  const proof = await proveFor("set-link", owner, owner, link);
  const { secretHash } = await post<{ secretHash: string }>("/api/paid-links", { proof, url });
  return secretHash;
}

/** Whether the Noren server can deliver this link as it is on chain now. */
export async function paidLinkStatus(page: string, link: string): Promise<{ ready: boolean; reason?: string }> {
  return post("/api/paid-links/status", { page, link });
}

/** Opens a paid link for the owner or a wallet that unlocked it. */
export async function openPaidLink(signer: string, page: string, link: string): Promise<string> {
  const key = `noren:paid:${page}:${link}:${signer}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return cached;
  } catch {
    /* storage can be blocked; signing again is fine */
  }
  const proof = await proveFor("reveal", signer, page, link);
  const { url } = await post<{ url: string }>("/api/unlock", { proof });
  try {
    sessionStorage.setItem(key, url);
  } catch {
    /* ignore */
  }
  return url;
}

/** A link id from its label: lowercase words joined by "-", plus a short tag. */
export function linkId(label: string, existing: string[]): string {
  const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 16) || "link";
  for (let n = 0; n < 50; n++) {
    const id = `${base}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 24);
    if (!existing.includes(id)) return id;
  }
  throw new Error("Could not name this link.");
}

export type PaidLinkDraft = { label: string; url: string; price: string };

export function checkPaidLinkDraft(d: PaidLinkDraft, count: number): string | null {
  if (count >= 10) return "A page holds at most 10 paid links.";
  const bad = checkLine(d.label.trim(), LIMITS.label);
  if (bad) return d.label.trim() ? bad : "Give the link a label fans see before paying.";
  if (checkUrl(d.url.trim())) return "The link must be an http:// or https:// address.";
  const price = parseGnot(d.price);
  if (price === null) return "Type the price in GNOT, like 3 or 0.5.";
  if (price < HUB.minUgnot) return `The smallest price is ${gnot(HUB.minUgnot)} GNOT.`;
  return null;
}
