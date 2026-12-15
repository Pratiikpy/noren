import "server-only";

// The unlock service (TEST-PLAN T-9, SECURITY S-8, S-17, ADR-17). Steps:
//   challenge  the server issues the exact text a wallet must sign: the site,
//              purpose, page, link, a single-use nonce and an expiry. Adena
//              1.23.1 does not bind the website into SignArbitrary, so the
//              text names the site for the wallet owner to see; a wallet that
//              does record the origin is held to this site (S-25).
//   setLink    the page owner proves their address; the server seals the URL
//              and returns the hash the owner puts on chain with SetPaidLink.
//   status     whether the server can deliver a link as it is on chain now;
//              the app checks it before a fan pays.
//   reveal     a wallet proves its address; if it is the owner or the hub
//              records that it paid to unlock the link, the URL is returned.

import { createHash, randomUUID } from "node:crypto";

import { getHubPage, hasUnlocked } from "@/lib/chain";
import { config } from "@/lib/config";
import { checkUrl, isAddress } from "@/lib/gno";

import { ServiceError } from "./errors";
import { newSalt, open, seal, secretHash } from "./linkcrypto";
import { verifyProof } from "./proof";
import { findLink, saveChallenge, saveLink, spendChallenge, unlockKey } from "./store";

export { ServiceError };

export const CHALLENGE_SECONDS = 300;
const LINK_ID = /^[a-z0-9-]{1,24}$/;

export type Purpose = "set-link" | "reveal" | "alerts";

const PURPOSE_TEXT: Record<Purpose, string> = {
  "set-link": "Store my paid link's address",
  reveal: "Open a paid link I unlocked",
  alerts: "Change my Noren alerts",
};

const now = () => Math.floor(Date.now() / 1000);

/** How a set-link challenge is kept: its SHA-256, so the secret address is never stored unsealed. */
const DIGEST = "sha256:";
const digestOf = (text: string) => DIGEST + createHash("sha256").update(text, "utf8").digest("hex");

function need<T>(v: T | null | undefined | false, status: number, message: string): T {
  if (v === null || v === undefined || v === false) throw new ServiceError(status, message);
  return v as T;
}

function checkTarget(page: unknown, link: unknown): { page: string; link: string } {
  need(typeof page === "string" && isAddress(page), 400, "Not a page address.");
  need(typeof link === "string" && LINK_ID.test(link), 400, "Not a paid-link id.");
  return { page: page as string, link: link as string };
}

/**
 * site is the origin the app is served from, shown inside the signed text.
 * For "set-link", url is the address being stored. It is part of the text the
 * wallet shows and signs, so the owner sees exactly which address fans will be
 * sent to, and a proof stores that address and no other (S-25): a look-alike
 * site relaying this challenge cannot slip in its own address unseen. The
 * server keeps only a hash of a set-link challenge, never the address in the clear.
 */
export async function challenge(purpose: unknown, page: unknown, link: unknown, site: string, url?: unknown): Promise<{ text: string; exp: number }> {
  need(purpose === "set-link" || purpose === "reveal" || purpose === "alerts", 400, "Unknown purpose.");
  const t = checkTarget(page, link);
  if (purpose === "set-link") need(typeof url === "string" && checkUrl(url) === null, 400, "Paid links must be http:// or https:// addresses.");
  const exp = now() + CHALLENGE_SECONDS;
  const nonce = randomUUID();
  // The wallet shows this text before signing, so it reads as a sentence.
  const text = JSON.stringify({
    noren: PURPOSE_TEXT[purpose as Purpose],
    site,
    warning: `Only sign this on ${site}`,
    purpose, page: t.page, link: t.link, ...(purpose === "set-link" ? { "fans who pay are sent to": url } : {}), nonce, exp, chain: config.chainId,
  });
  await saveChallenge({ nonce, text: purpose === "set-link" ? digestOf(text) : text, purpose: purpose as string, page: t.page, link: t.link, exp }, now());
  return { text, exp };
}

/** Verifies a signed proof and spends its challenge; returns who signed what. */
export async function spend(proof: unknown, purpose: Purpose): Promise<{ signer: string; page: string; link: string; text: string }> {
  const v = verifyProof(proof, config.chainId);
  if (!v.ok) throw new ServiceError(401, `The signature did not check out (${v.reason}).`);
  let nonce = "";
  try {
    const parsed = JSON.parse(v.data) as { nonce?: unknown } | null;
    nonce = parsed && typeof parsed.nonce === "string" ? parsed.nonce : "";
  } catch {
    throw new ServiceError(400, "That is not a Noren challenge.");
  }
  const c = need(await spendChallenge(nonce, now()), 401, "This request expired or was already used. Try again.");
  const issued = c.text.startsWith(DIGEST) ? c.text === digestOf(v.data) : c.text === v.data;
  need(issued && c.purpose === purpose, 401, "That is not the challenge this server issued.");
  // A wallet that records the requesting website in the signature (newer
  // Adena) proves where it was signed: it must be this site, which stops a
  // look-alike site relaying our challenge to a victim's wallet (S-25).
  if (v.origin !== undefined) {
    need(v.origin === (JSON.parse(v.data) as { site?: unknown }).site, 401, "This was signed on another website. Sign it on Noren itself.");
  }
  return { signer: v.signer, page: c.page, link: c.link, text: v.data };
}

export async function setLink(proof: unknown, url: unknown): Promise<{ secretHash: string }> {
  const key = need(unlockKey(), 503, "Paid links are not set up on this Noren server yet.");
  const { signer, page, link, text } = await spend(proof, "set-link");
  need(signer === page, 403, "Only the page's owner can store its paid links.");
  need(typeof url === "string" && checkUrl(url) === null, 400, "Paid links must be http:// or https:// addresses.");
  const signedUrl = (JSON.parse(text) as Record<string, unknown>)["fans who pay are sent to"];
  need(signedUrl === url, 403, "This signature was for a different address. Add the link again.");
  const hub = need(await getHubPage(page), 404, "Open your Noren page before adding paid links.");
  const salt = newSalt();
  const hash = secretHash(salt, link, url as string);
  const onChain = new Map(hub.paidLinks.map((l) => [l.id, l.secretHash]));
  await saveLink(page, link, hash, seal(key, url as string, `${page}|${link}|${hash}`), now(), onChain);
  return { secretHash: hash };
}

/** Whether this server holds the URL for the link as it is on chain now. */
export async function status(page: unknown, link: unknown): Promise<{ ready: boolean; reason?: string }> {
  if (!unlockKey()) return { ready: false, reason: "Paid links are not set up on this Noren server yet." };
  const t = checkTarget(page, link);
  const hub = await getHubPage(t.page);
  const onChain = hub?.paidLinks.find((l) => l.id === t.link);
  if (!onChain) return { ready: false, reason: "This paid link no longer exists." };
  if (!(await findLink(t.page, t.link, onChain.secretHash))) {
    return { ready: false, reason: "The owner hasn't finished setting up this link, so it can't open yet. Don't pay for it now." };
  }
  return { ready: true };
}

/**
 * Which of a page's paid links this server can deliver, from its own store
 * only (no chain read): the ids whose sealed address matches the on-chain hash.
 */
export async function deliverableLinks(page: string, links: { id: string; secretHash: string }[]): Promise<string[]> {
  if (!unlockKey()) return [];
  const found = await Promise.all(links.map((l) => findLink(page, l.id, l.secretHash)));
  return links.filter((_, i) => found[i] !== null).map((l) => l.id);
}

export async function reveal(proof: unknown): Promise<{ url: string }> {
  const key = need(unlockKey(), 503, "Paid links are not set up on this Noren server yet.");
  const { signer, page, link } = await spend(proof, "reveal");
  const hub = need(await getHubPage(page), 404, "This page has no Noren hub page.");
  const onChain = need(hub.paidLinks.find((l) => l.id === link), 404, "This paid link no longer exists.");
  need(signer === page || (await hasUnlocked(page, link, signer, onChain.secretHash)), 402, "This wallet has not unlocked this link yet.");
  const sealed = need(await findLink(page, link, onChain.secretHash), 404, "This link's address is not stored on this Noren server.");
  return { url: open(key, sealed, `${page}|${link}|${onChain.secretHash}`) };
}
