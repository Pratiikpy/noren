// The browser side of paid links: a signed owner or buyer proof (noren-api.ts)
// goes with each request. See src/server/unlock.ts for what the server checks.

import { sha256Hex } from "./alerts-binding";
import { checkLine, checkUrl, gnot, HUB, LIMITS, parseGnot } from "./gno";
import { post, prove } from "./noren-api";

/** The owner stores a link's URL; returns the hash for SetPaidLink. */
export async function storePaidLink(owner: string, link: string, url: string): Promise<string> {
  // The signature covers this exact address (its SHA-256), so it can store no other.
  const proof = await prove("set-link", owner, owner, link, await sha256Hex(url));
  const { secretHash } = await post<{ secretHash: string }>("/api/paid-links", { proof, url });
  return secretHash;
}

/** Whether the Noren server can deliver this link as it is on chain now. */
export async function paidLinkStatus(page: string, link: string): Promise<{ ready: boolean; reason?: string }> {
  return post("/api/paid-links/status", { page, link });
}

/**
 * Links already opened in this tab, kept in memory only: a paid address is
 * not written to the browser's storage, so it leaves with the tab.
 */
const opened = new Map<string, string>();

/** Opens a paid link for the owner or a wallet that unlocked it. */
export async function openPaidLink(signer: string, page: string, link: string): Promise<string> {
  const key = `${page}:${link}:${signer}`;
  const cached = opened.get(key);
  if (cached) return cached;
  const proof = await prove("reveal", signer, page, link);
  const { url } = await post<{ url: string }>("/api/unlock", { proof });
  // The server stores only http(s) addresses; check again before it becomes a link.
  if (typeof url !== "string" || checkUrl(url) !== null) throw new Error("The Noren server sent back an address that is not a web link.");
  opened.set(key, url);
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
