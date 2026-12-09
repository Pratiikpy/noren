import { describe, expect, it } from "vitest";

import { checkTip, tipCostUgnot, tipStorageBytes, tipUgnot } from "./tips";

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
  it("covers the measured storage: ~690 bytes first, ~90 repeat (ADR-15)", () => {
    expect(tipStorageBytes(true, "")).toBeGreaterThanOrEqual(691);
    expect(tipStorageBytes(false, "")).toBeGreaterThanOrEqual(89);
    expect(tipCostUgnot(true) - tipCostUgnot(false)).toBe((750 - 120) * 100);
  });
  it("counts the message in UTF-8 bytes", () => {
    expect(tipStorageBytes(false, "暖簾") - tipStorageBytes(false, "")).toBe(Math.ceil(6 * 1.25));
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
  it("refuses when the wallet cannot cover the tip and the fee", () => {
    const r = checkTip({ ...base, balanceUgnot: 3_000_000 });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/3\.105 GNOT/);
  });
});
