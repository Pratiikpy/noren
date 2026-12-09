// The wishlist, as the hub stores it (r/hub/v3 SetWishes): at most 10 items,
// one per line, "<name>\t<icon>\t<cost in ugnot>". Tips received after the
// list is saved fill the items in order. Saving a new list starts that
// progress again from zero, so the editor says so before the owner saves.

import { checkLine, gnot, HUB, LIMITS, parseGnot } from "./gno";

export const MAX_WISHES = 10;

/** Icons the page can draw for a wish; the hub accepts any short slug. */
export const WISH_ICONS = ["gift", "bag", "brush", "book", "music", "code", "play", "matcha", "card", "pin", "lantern", "sparkle"] as const;

export type WishDraft = { name: string; icon: string; cost: string };

export type WishCheck = { ok: true; encoded: string } | { ok: false; index: number; reason: string };

export function checkWishes(list: WishDraft[]): WishCheck {
  if (list.length > MAX_WISHES) return { ok: false, index: MAX_WISHES, reason: `A wishlist holds at most ${MAX_WISHES} items.` };
  const lines: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    const name = w.name.trim();
    const bad = checkLine(name, LIMITS.wishName);
    if (bad) return { ok: false, index: i, reason: name ? bad : "Name each wish." };
    if (name.includes("\t")) return { ok: false, index: i, reason: "Use a single line, without tabs." };
    if (!(WISH_ICONS as readonly string[]).includes(w.icon)) return { ok: false, index: i, reason: "Pick an icon for this wish." };
    const cost = parseGnot(w.cost);
    if (cost === null) return { ok: false, index: i, reason: "Type what it costs in GNOT, like 12 or 3.5." };
    if (cost < HUB.minUgnot) return { ok: false, index: i, reason: `A wish costs at least ${gnot(HUB.minUgnot)} GNOT.` };
    lines.push(`${name}\t${w.icon}\t${cost}`);
  }
  return { ok: true, encoded: lines.join("\n") };
}
