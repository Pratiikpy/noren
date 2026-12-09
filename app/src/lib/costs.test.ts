import { describe, expect, it } from "vitest";

import { depositUgnot, feeUgnot, gasFor, storage, STORAGE } from "./costs";
import { claimMessages, pledge, tip } from "./tx";

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const content = { name: "Hana", bio: "", avatar: "", theme: "sakura", links: "" };
const settings = { unit: "matcha", priceUgnot: 1_000_000, thanks: "", listed: true };

// Every budget must cover the highest value measured on onyx (ADR-15, ADR-16).
describe("measured costs", () => {
  it("budgets gas above every measured transaction", () => {
    expect(gasFor([tip(OWNER, OWNER, 1, "")])).toBeGreaterThan(22_933_176);
    expect(gasFor([pledge(OWNER, OWNER, 1, "")])).toBeGreaterThan(27_284_943);
    const claim = claimMessages({ owner: OWNER, namespace: "nym-hanamori001", register: true, content, settings });
    expect(gasFor(claim)).toBeGreaterThan(52_201_338);
  });

  it("budgets storage above every measured transaction", () => {
    expect(storage.claim(true)).toBeGreaterThan(2_342 + 3_147 + 7_158);
    expect(storage.claim(false)).toBeGreaterThan(3_206 + 7_158);
    expect(storage.upgrade()).toBeGreaterThan(3_094 + 7_158);
    expect(storage.tip(true, "")).toBeGreaterThan(1_105);
    expect(storage.tip(false, "")).toBeGreaterThan(89);
    // A supporter's first pledge to a goal: 581 (bucket new) and 125 (bucket existing).
    expect(storage.pledge(false, true, "")).toBeGreaterThan(581);
    expect(storage.goal("Storage test goal")).toBeGreaterThan(1_487);
    expect(STORAGE.publish).toBeGreaterThan(67);
    expect(storage.paidLink("Zine PDF (full issue)")).toBeGreaterThan(1_081);
    expect(storage.unlock(true)).toBeGreaterThan(709);
    expect(storage.unlock(true)).toBeGreaterThan(1_638);
    expect(storage.ema(1, "x")).toBeGreaterThan(82);
    expect(storage.react(true)).toBeGreaterThan(497);
    expect(storage.react(false)).toBeGreaterThan(6);
    expect(storage.wishes(2, ["Risograph ink", "brush", "2000000"].join("\t") + "\n" + ["Stapler 暖簾", "gift", "3000000"].join("\t"))).toBeGreaterThan(1_385);
  });

  it("prices at the chain's rates", () => {
    expect(depositUgnot(1_000)).toBe(100_000);
    expect(feeUgnot([tip(OWNER, OWNER, 1, "")])).toBe(32_000);
  });

  it("counts user text by UTF-8 bytes", () => {
    expect(storage.tip(false, "暖簾") - storage.tip(false, "")).toBe(Math.ceil(6 * 1.25));
  });
});
