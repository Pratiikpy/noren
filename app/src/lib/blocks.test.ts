import { describe, expect, it } from "vitest";

import { BLOCKS, decodeHidden, encodeHidden, LINKS_ONLY } from "./blocks";

describe("hidden blocks (blocks/v0)", () => {
  it("mirrors the realm's six keys", () => {
    expect(BLOCKS.map((b) => b.key)).toEqual(["goal", "wish", "supporters", "seals", "reacts", "ema"]);
  });

  it("writes known keys once, in display order", () => {
    expect(encodeHidden(["ema", "goal", "ema"])).toBe("goal,ema");
    expect(encodeHidden([])).toBe("");
  });

  it("reads like the realm: anything invalid hides nothing", () => {
    expect(decodeHidden("goal,ema")).toEqual(["goal", "ema"]);
    expect(decodeHidden("tips")).toEqual([]);
    expect(decodeHidden("goal,goal")).toEqual([]);
    expect(decodeHidden("")).toEqual([]);
  });

  it("'Just links + tips' hides the goal, wishlist, reactions and the wall", () => {
    expect([...LINKS_ONLY].sort()).toEqual(["ema", "goal", "reacts", "wish"]);
  });
});
