// The hub blocks a page can hide, mirroring gno.land/p/nym-noren001/blocks/v1
// (ADR-34). Hidden blocks keep their data; the page only stops showing them,
// on gno.land and here alike.

export const BLOCKS = [
  { key: "goal", label: "Goal bar" },
  { key: "wish", label: "Wishlist" },
  { key: "supporters", label: "Recent supporters" },
  { key: "seals", label: "Seals" },
  { key: "reacts", label: "Reactions" },
  { key: "ema", label: "Ema wall" },
] as const;

export type BlockKey = (typeof BLOCKS)[number]["key"];

const KEYS: readonly string[] = BLOCKS.map((b) => b.key);

/** The realm's form: known keys, each once, comma-separated, in display order. */
export function encodeHidden(hidden: readonly string[]): string {
  return KEYS.filter((k) => hidden.includes(k)).join(",");
}

/** Reads the realm's form; anything unknown or invalid hides nothing, as the realm does. */
export function decodeHidden(s: string): BlockKey[] {
  if (!s) return [];
  const parts = s.split(",");
  if (parts.some((p) => !KEYS.includes(p)) || new Set(parts).size !== parts.length) return [];
  return parts as BlockKey[];
}

/** What a page does, as the editor's first step offers it (the prototype's intents). */
export const INTENTS = [
  { key: "goal", label: "Raise for a goal", icon: "target", shows: ["goal"] },
  { key: "wish", label: "Wishlist", icon: "gift", shows: ["wish"] },
  { key: "ema", label: "Guestbook", icon: "ema", shows: ["ema"] },
] as const;

/** "Just links + tips": hides the goal, the wishlist, reactions and the ema wall. */
export const LINKS_ONLY: readonly BlockKey[] = ["goal", "wish", "reacts", "ema"];
