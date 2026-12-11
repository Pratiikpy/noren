// Typed views of the Noren hub's getters (gno/r/hub/v6/reads.gno). The field
// lists must match the Go structs' field order exactly; views.test.ts checks
// them against the Go source.

import { struct, type Decoded } from "./typed";

export const RECENT_FIELDS = ["Fan", "Ugnot", "Message", "Height", "Kind"] as const;
export const GOAL_FIELDS = ["ID", "Title", "TargetUgnot", "RaisedUgnot", "RefundedUgnot", "Backers", "LargestUgnot", "Deadline", "Status"] as const;
export const WISH_FIELDS = ["Name", "Icon", "CostUgnot", "CoveredUgnot"] as const;
export const PAID_LINK_FIELDS = ["ID", "Label", "PriceUgnot", "SecretHash", "Unlocks"] as const;
export const EMA_FIELDS = ["ID", "Fan", "Text", "Height", "Hidden", "Pinned"] as const;
export const PAGE_FIELDS = [
  "Owner", "Unit", "PriceUgnot", "Thanks", "Listed", "OpenedAt", "Supporters", "TippedUgnot", "WithdrawnUgnot",
  "Reactions", "Recent", "Goal", "Goals", "Wishes", "PaidLinks", "EmaCount", "Height", "EmaSupportersOnly", "Settling",
] as const;
export const TOTALS_FIELDS = ["Pages", "SentUgnot", "HeldUgnot", "Supports", "Wishes"] as const;

export type Recent = { fan: string; ugnot: number; message: string; height: number; kind: string };
export type Goal = {
  id: number; title: string; targetUgnot: number; raisedUgnot: number; refundedUgnot: number;
  backers: number; largestUgnot: number; deadline: number;
  status: "open" | "succeeded" | "failed" | "withdrawn" | "cancelled" | "unclaimed";
};
export type Wish = { name: string; icon: string; costUgnot: number; coveredUgnot: number };
export type PaidLink = { id: string; label: string; priceUgnot: number; secretHash: string; unlocks: number };
export type Ema = { id: number; fan: string; text: string; height: number; hidden: boolean; pinned: boolean };
export type HubPage = {
  owner: string; unit: string; priceUgnot: number; thanks: string; listed: boolean; openedAt: number;
  supporters: number; tippedUgnot: number; withdrawnUgnot: number; reactions: number[];
  recent: Recent[]; goal: Goal | null; goals: number; wishes: Wish[]; paidLinks: PaidLink[];
  emaCount: number; height: number; emaSupportersOnly: boolean;
  /** Earlier goals whose backers still have pledges to take back (hub/v5; empty on older hubs). */
  settling: Goal[];
};

/** The hub's running totals (hub/v5 Totals). */
export type Totals = { pages: number; sentUgnot: number; heldUgnot: number; supports: number; wishes: number };

const s = (v: Decoded) => (typeof v === "string" ? v : "");
const n = (v: Decoded) => (typeof v === "number" ? v : 0);
const b = (v: Decoded) => v === true;
const list = (v: Decoded) => (Array.isArray(v) ? v : []);

export function toRecent(v: Decoded): Recent {
  const f = struct(v, RECENT_FIELDS);
  return { fan: s(f.Fan), ugnot: n(f.Ugnot), message: s(f.Message), height: n(f.Height), kind: s(f.Kind) };
}

export function toGoal(v: Decoded): Goal | null {
  if (v === null) return null;
  const f = struct(v, GOAL_FIELDS);
  if (n(f.ID) === 0) return null;
  return {
    id: n(f.ID), title: s(f.Title), targetUgnot: n(f.TargetUgnot), raisedUgnot: n(f.RaisedUgnot),
    refundedUgnot: n(f.RefundedUgnot), backers: n(f.Backers), largestUgnot: n(f.LargestUgnot),
    deadline: n(f.Deadline), status: s(f.Status) as Goal["status"],
  };
}

export function toWish(v: Decoded): Wish {
  const f = struct(v, WISH_FIELDS);
  return { name: s(f.Name), icon: s(f.Icon), costUgnot: n(f.CostUgnot), coveredUgnot: n(f.CoveredUgnot) };
}

export function toPaidLink(v: Decoded): PaidLink {
  const f = struct(v, PAID_LINK_FIELDS);
  return { id: s(f.ID), label: s(f.Label), priceUgnot: n(f.PriceUgnot), secretHash: s(f.SecretHash), unlocks: n(f.Unlocks) };
}

export function toEma(v: Decoded): Ema {
  const f = struct(v, EMA_FIELDS);
  return { id: n(f.ID), fan: s(f.Fan), text: s(f.Text), height: n(f.Height), hidden: b(f.Hidden), pinned: b(f.Pinned) };
}

/** Fields every hub version's PageView has (hub/v2 to Height); later versions add more after them. */
const PAGE_FIELDS_ALWAYS = PAGE_FIELDS.indexOf("Height") + 1;

export function toHubPage(v: Decoded): HubPage {
  // A malformed answer must not turn into a page of zeros: check the shape first.
  if (!Array.isArray(v) || v.length < PAGE_FIELDS_ALWAYS || typeof v[0] !== "string" || !v[0] || typeof v[1] !== "string" || typeof v[2] !== "number") {
    throw new Error("unexpected page view from the hub");
  }
  const f = struct(v, PAGE_FIELDS);
  return {
    owner: s(f.Owner), unit: s(f.Unit), priceUgnot: n(f.PriceUgnot), thanks: s(f.Thanks), listed: b(f.Listed),
    openedAt: n(f.OpenedAt), supporters: n(f.Supporters), tippedUgnot: n(f.TippedUgnot),
    withdrawnUgnot: n(f.WithdrawnUgnot), reactions: list(f.Reactions).map(n),
    recent: list(f.Recent).map(toRecent), goal: toGoal(f.Goal), goals: n(f.Goals),
    wishes: list(f.Wishes).map(toWish), paidLinks: list(f.PaidLinks).map(toPaidLink),
    emaCount: n(f.EmaCount), height: n(f.Height), emaSupportersOnly: b(f.EmaSupportersOnly),
    settling: list(f.Settling).map(toGoal).filter((g): g is Goal => g !== null),
  };
}

export function toTotals(v: Decoded): Totals {
  const f = struct(v, TOTALS_FIELDS);
  return { pages: n(f.Pages), sentUgnot: n(f.SentUgnot), heldUgnot: n(f.HeldUgnot), supports: n(f.Supports), wishes: n(f.Wishes) };
}

export const STREET_FIELDS = ["Owner", "Unit", "PriceUgnot", "Supporters", "TippedUgnot", "Reactions", "OpenedAt", "HasGoal"] as const;

/** One listed page on the Noren street (hub Street). */
export type StreetPage = {
  owner: string; unit: string; priceUgnot: number; supporters: number; tippedUgnot: number;
  reactions: number; openedAt: number; hasGoal: boolean;
};

export function toStreetPage(v: Decoded): StreetPage {
  const f = struct(v, STREET_FIELDS);
  return {
    owner: s(f.Owner), unit: s(f.Unit), priceUgnot: n(f.PriceUgnot), supporters: n(f.Supporters),
    tippedUgnot: n(f.TippedUgnot), reactions: n(f.Reactions), openedAt: n(f.OpenedAt), hasGoal: b(f.HasGoal),
  };
}
