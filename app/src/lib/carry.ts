// Carrying a page to a new hub version (ADR-27, ADR-28). Hub paths are
// immutable, so a page that lives on an earlier hub is reopened on the
// current one when its owner next publishes. Everything that is the owner's
// own setting comes along in that same signature: tip unit, price, thank-you
// note, listing, wishlist and paid links (a paid link keeps its id and hash,
// so its sealed address on the server and the unlocks fans already paid for
// stay valid). What cannot move is said plainly instead: supporters' history
// stays on the earlier hub, and a goal's escrow settles where it was pledged.

import { storage } from "./costs";
import { md } from "./text";
import { setPaidLink, setWishes, type AdenaMessage } from "./tx";
import type { Goal, HubPage } from "./views";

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

/** The messages that set the carried wishlist and paid links on the current hub. */
export function carryMessages(owner: string, c: Carry): AdenaMessage[] {
  return [
    ...(c.wishes ? [setWishes(owner, c.wishes)] : []),
    ...c.paidLinks.map((l) => setPaidLink(owner, l.id, l.label, l.priceUgnot, l.secretHash)),
  ];
}

/** Storage the carried items lock, in bytes, for the cost estimate. */
export function carryStorageBytes(c: Carry): number {
  return (c.wishes ? storage.wishes(c.wishCount, c.wishes) : 0) + c.paidLinks.reduce((n, l) => n + storage.paidLink(l.label), 0);
}
