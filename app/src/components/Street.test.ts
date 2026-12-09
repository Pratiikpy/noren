import { describe, expect, it } from "vitest";

import type { StreetCard } from "@/lib/street-server";

import { filterStreet } from "./Street";

const card = (over: Partial<StreetCard>): StreetCard => ({
  address: "g1", handle: "x", name: "X", bio: "", avatar: "", theme: "sakura", unit: "matcha",
  supporters: 0, tippedUgnot: 0, reactions: 0, openedAt: 0, goalPct: null, ...over,
});

const cards = [
  card({ address: "a", name: "Hana Mori", bio: "Illustrator", supporters: 5, openedAt: 10, goalPct: 40 }),
  card({ address: "b", name: "Kenji", bio: "Lo-fi beats", supporters: 9, openedAt: 30 }),
  card({ address: "c", name: "Mira", bio: "Realm builder", supporters: 5, reactions: 7, openedAt: 20, goalPct: 90 }),
];

describe("filterStreet", () => {
  it("sorts by supporters, then reactions", () => {
    expect(filterStreet(cards, "", "loved").map((c) => c.address)).toEqual(["b", "c", "a"]);
  });
  it("sorts newest first", () => {
    expect(filterStreet(cards, "", "new").map((c) => c.address)).toEqual(["b", "c", "a"]);
  });
  it("shows only running goals, closest first", () => {
    expect(filterStreet(cards, "", "goal").map((c) => c.address)).toEqual(["c", "a"]);
  });
  it("searches name, handle and bio, ignoring case", () => {
    expect(filterStreet(cards, "BEATS", "loved").map((c) => c.address)).toEqual(["b"]);
    expect(filterStreet(cards, "nobody", "loved")).toEqual([]);
  });
});
