import { describe, expect, it } from "vitest";

import { checkWishes } from "./wishes";

describe("checkWishes (hub SetWishes rules)", () => {
  it("encodes items as name, icon and ugnot cost, one per line", () => {
    expect(checkWishes([{ name: "Brush set", icon: "brush", cost: "12" }, { name: "Paper 暖簾", icon: "book", cost: "0.5" }])).toEqual({
      ok: true,
      encoded: "Brush set\tbrush\t12000000\nPaper 暖簾\tbook\t500000",
    });
  });
  it("encodes an empty list as an empty string (clears the wishlist)", () => {
    expect(checkWishes([])).toEqual({ ok: true, encoded: "" });
  });
  it("refuses more than 10 items", () => {
    const many = Array.from({ length: 11 }, () => ({ name: "x", icon: "gift", cost: "1" }));
    expect(checkWishes(many).ok).toBe(false);
  });
  it("points at the first bad item", () => {
    expect(checkWishes([{ name: "ok", icon: "gift", cost: "1" }, { name: "", icon: "gift", cost: "1" }])).toMatchObject({ ok: false, index: 1 });
    expect(checkWishes([{ name: "x".repeat(41), icon: "gift", cost: "1" }])).toMatchObject({ ok: false, index: 0 });
    expect(checkWishes([{ name: "a\tb", icon: "gift", cost: "1" }])).toMatchObject({ ok: false });
    expect(checkWishes([{ name: "x", icon: "rocket", cost: "1" }])).toMatchObject({ ok: false });
    expect(checkWishes([{ name: "x", icon: "gift", cost: "0.001" }])).toMatchObject({ ok: false });
  });
});
