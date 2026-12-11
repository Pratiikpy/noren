// Carrying a page to a new hub version (ADR-27, ADR-28). Hub paths are
// immutable, so a page that lives on an earlier hub is reopened on the
// current one when its owner next publishes. Everything that is the owner's
// own setting comes along in that same signature: tip unit, price, thank-you
// note, listing, wishlist and paid links (a paid link keeps its id and hash,
// so its sealed address on the server and the unlocks fans already paid for
// stay valid). What cannot move is said plainly instead: supporters' history
// stays on the earlier hub, and a goal's escrow settles where it was pledged.

import { config } from "./config";
import { storage } from "./costs";
import { md } from "./text";
import { setPaidLink, setWishes, type AdenaMessage } from "./tx";
import type { Ema, Goal, HubPage, Recent } from "./views";

export type CarriedLink = { id: string; label: string; priceUgnot: number; secretHash: string };

export type Carry = {
  fromHub: string;
  /** The wishlist in SetWishes form ("" when there is none). */
  wishes: string;
  wishCount: number;
  paidLinks: CarriedLink[];
  /** A goal on the earlier hub that still holds GNOT; it settles there. */
  goal: Goal | null;
  supporters: number;
  /** Bytes the carried recent support and wishes add on the current hub (carriedBytes). */
  extraBytes?: number;
};

/**
 * Whether a goal still has GNOT to settle where it was pledged: open or
 * reached (the owner withdraws there), or missed or cancelled with pledges
 * not yet taken back (backers refund there).
 */
export function goalStillHolds(g: Goal): boolean {
  if (g.status === "open" || g.status === "succeeded") return true;
  if (g.status === "failed" || g.status === "cancelled" || g.status === "unclaimed") return g.raisedUgnot > g.refundedUgnot;
  return false;
}

/** What a page on an earlier hub brings with it. */
export function carryFrom(fromHub: string, page: HubPage): Carry {
  return {
    fromHub,
    wishes: page.wishes.map((w) => `${md(w.name)}\t${w.icon}\t${w.costUgnot}`).join("\n"),
    wishCount: page.wishes.length,
    paidLinks: page.paidLinks.map((l) => ({ id: l.id, label: md(l.label), priceUgnot: l.priceUgnot, secretHash: l.secretHash })),
    goal: page.goal && goalStillHolds(page.goal) ? page.goal : null,
    supporters: page.supporters,
  };
}

/**
 * The supporter count the current hub carries when the page opens there: the
 * largest count among the two hubs before it (hub/v6 carry.gno reads hub/v5
 * and hub/v4), which has nobody in it twice.
 */
export function carriedSupporters(earlier: { hubPath: string; page: HubPage }[]): number {
  const sources = new Set(config.previousHubPaths.slice(0, 2));
  return earlier.filter((e) => sources.has(e.hubPath)).reduce((n, e) => Math.max(n, e.page.supporters), 0);
}

/** The messages that set the carried wishlist and paid links on the current hub. */
export function carryMessages(owner: string, c: Carry): AdenaMessage[] {
  return [
    ...(c.wishes ? [setWishes(owner, c.wishes)] : []),
    ...c.paidLinks.map((l) => setPaidLink(owner, l.id, l.label, l.priceUgnot, l.secretHash)),
  ];
}

/** Storage the carried items lock, in bytes, for the cost estimate. */
export function carryStorageBytes(c: Carry): number {
  return (c.wishes ? storage.wishes(c.wishCount, c.wishes) : 0) + c.paidLinks.reduce((n, l) => n + storage.paidLink(l.label), 0) + (c.extraBytes ?? 0);
}

const utf8 = (s: string) => new TextEncoder().encode(s).length;
/** Recent payments and wall wishes the hub keeps when a page moves (hub/v6 carry.gno). */
const RECENT_SIZE = 10;
const WALL_CHUNK = 20;
const MAX_PINNED = 3;

/**
 * The bytes the current hub stores when the page opens there: the newest 10
 * recent payments from the two hubs before it, and the newest visible wishes
 * (one chunk of 20 at most, the newest 3 pinned ones among them, pinned ones
 * stored twice), chosen exactly as hub/v6 carry.gno chooses them. The packed
 * lines are what grows; the chunk's tree entry costs STORAGE.emaNewChunk.
 */
export function carriedBytes(recents: Recent[], wishes: Ema[]): number {
  const newest = [...recents].sort((a, b) => b.height - a.height).slice(0, RECENT_SIZE);
  const recentBytes = newest.reduce((n, r) => n + utf8(`${r.fan}|${r.ugnot}|${r.height}|${r.kind}|${r.message}`) + 1, 0);
  const visible = wishes.filter((w) => !w.hidden).sort((a, b) => a.height - b.height);
  const unique: { w: Ema; pin: boolean }[] = [];
  for (const w of visible) {
    const twin = unique.find((u) => u.w.fan === w.fan && u.w.height === w.height && u.w.text === w.text);
    if (twin) twin.pin = twin.pin || w.pinned;
    else unique.push({ w, pin: w.pinned });
  }
  let pins = 0;
  for (let i = unique.length - 1; i >= 0; i--) {
    if (unique[i].pin && ++pins > MAX_PINNED) unique[i].pin = false;
  }
  let room = WALL_CHUNK - Math.min(pins, MAX_PINNED);
  const kept: { w: Ema; pin: boolean }[] = [];
  for (let i = unique.length - 1; i >= 0; i--) {
    if (unique[i].pin || room > 0) {
      if (!unique[i].pin) room--;
      kept.unshift(unique[i]);
    }
  }
  const line = (k: { w: Ema }, id: number) => utf8(`${id}|${k.w.fan}|${k.w.height}|0|${k.w.text}`) + 1;
  const wallBytes = kept.reduce((n, k, i) => n + line(k, i + 1) * (k.pin ? 2 : 1), 0);
  return recentBytes + (kept.length ? wallBytes + storage.emaChunk : 0);
}
