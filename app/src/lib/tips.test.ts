import { describe, expect, it } from "vitest";

import { checkTip, tipCostUgnot, tipUgnot } from "./tips";

const base = {
  choice: { quantity: 3, custom: "" },
  priceUgnot: 1_000_000,
  message: "",
  fan: "g1fan",
  owner: "g1owner",
  balanceUgnot: 100_000_000,
  firstTime: true,
};

describe("tip amounts", () => {
  it("multiplies the unit price by the quantity", () => {
    expect(tipUgnot({ quantity: 5, custom: "" }, 2_000_000)).toBe(10_000_000);
  });
  it("prefers a custom amount", () => {
    expect(tipUgnot({ quantity: 5, custom: "0.25" }, 2_000_000)).toBe(250_000);
  });
  it("rejects a custom amount that is not a number", () => {
    expect(tipUgnot({ quantity: 1, custom: "1e3" }, 1)).toBeNull();
  });
  it("charges a first tip more storage than a repeat", () => {
    expect(tipCostUgnot(true) - tipCostUgnot(false)).toBe((1_200 - 120) * 100);
  });
});

describe("checkTip", () => {
  it("accepts an ordinary tip", () => {
    expect(checkTip(base)).toEqual({ ok: true, ugnot: 3_000_000 });
  });
  it("refuses your own page, as the hub does", () => {
    expect(checkTip({ ...base, fan: "g1owner" }).ok).toBe(false);
  });
  it("refuses less than 0.01 GNOT", () => {
    expect(checkTip({ ...base, choice: { quantity: 1, custom: "0.009" } }).ok).toBe(false);
    expect(checkTip({ ...base, choice: { quantity: 1, custom: "0.01" } }).ok).toBe(true);
  });
  it("refuses a message with a line break or over 120 characters", () => {
    expect(checkTip({ ...base, message: "a\nb" }).ok).toBe(false);
    expect(checkTip({ ...base, message: "x".repeat(121) }).ok).toBe(false);
    expect(checkTip({ ...base, message: "あ".repeat(120) }).ok).toBe(true);
  });
  it("refuses when the wallet cannot cover the tip, the fee and the worst-case deposit", () => {
    // 3 GNOT tip + 0.045 fee + 1,200 bytes of supporter record + 7,000 bytes of
    // room for the storage index to grow (costs.ts indexGrowth), at 100 ugnot a byte.
    const r = checkTip({ ...base, balanceUgnot: 3_000_000 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/needs 3\.865 GNOT/);
  });
});
