import { describe, expect, it } from "vitest";

import { depositUgnot, feeForGas, feeUgnot, gasFor, storage, STORAGE } from "./costs";
import { claimMessages, hangEma, hideEma, openPage, pinEma, pledge, react, refund, setEmaWall, tip, unlock } from "./tx";

const HASH = "ab".repeat(32);

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const content = { name: "Hana", bio: "", avatar: "", theme: "sakura", links: "", social: "", layout: "", hidden: "" };
const settings = { unit: "matcha", priceUgnot: 1_000_000, thanks: "", listed: true };

// Every budget must cover the highest value measured on onyx (ADR-15, ADR-16).
describe("measured costs", () => {
  it("budgets gas above every measured transaction", () => {
    expect(gasFor([tip(OWNER, OWNER, 1, "")])).toBeGreaterThan(22_933_176);
    expect(gasFor([pledge(OWNER, OWNER, 1, 1, "")])).toBeGreaterThan(27_284_943);
    const claim = claimMessages({ owner: OWNER, namespace: "nym-hanamori001", register: true, content, settings });
    expect(gasFor(claim)).toBeGreaterThan(52_201_338);
    // Hub v6 (ADR-41): first-time support asks hub v5, v4 and v3; a moved page's OpenPage carries.
    expect(gasFor([tip(OWNER, OWNER, 1, "")])).toBeGreaterThan(30_773_183 * 1.4);
    expect(gasFor([pledge(OWNER, OWNER, 1, 1, "")])).toBeGreaterThan(38_374_568 * 1.4);
    expect(gasFor([unlock(OWNER, OWNER, "id", HASH, 1)])).toBeGreaterThan(35_764_632 * 1.35);
    expect(gasFor([hangEma(OWNER, OWNER, "a wish")])).toBeGreaterThan(28_907_260 * 1.4);
    expect(gasFor([refund(OWNER, OWNER, 1)])).toBeGreaterThan(22_711_939 * 1.4);
    expect(gasFor([openPage(OWNER, settings)])).toBeGreaterThan(37_102_691 * 1.4);
    // Hub v6 owner and community calls, sent through Adena in journey J7/J8.
    expect(gasFor([hangEma(OWNER, OWNER, "a wish")])).toBeGreaterThan(19_456_989 * 1.4);
    expect(gasFor([react(OWNER, OWNER, "sakura")])).toBeGreaterThan(10_346_916 * 1.4);
    expect(gasFor([pinEma(OWNER, 1)])).toBeGreaterThan(14_744_216 * 1.4);
    expect(gasFor([hideEma(OWNER, 1)])).toBeGreaterThan(16_353_044 * 1.4);
    expect(gasFor([setEmaWall(OWNER, true)])).toBeGreaterThan(7_250_014 * 1.4);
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
    expect(feeUgnot([tip(OWNER, OWNER, 1, "")])).toBe(45_000);
  });

  it("counts user text by UTF-8 bytes, with room for every character to be escaped", () => {
    expect(storage.tip(false, "暖簾") - storage.tip(false, "")).toBe(6 * 2);
  });
  it("counts a publish by what it adds over the published page", () => {
    expect(storage.publish("hello world", "hello")).toBe(120 + 6 * 2);
    expect(storage.publish("short", "a much longer bio")).toBe(120);
  });
  it("counts a claim's content in its source, its state and its card", () => {
    expect(storage.claim(false, "abc", "ab") - storage.claim(false)).toBe(2 * 6 + 4);
  });
});

describe("fees at the live gas price", () => {
  it("pays the floor while the block price is at the floor, and 1.25 times the price above it", () => {
    expect(feeForGas(45_000_000)).toBe(45_000);
    expect(feeForGas(45_000_000, { amount: 1, gas: 1000 })).toBe(45_000);
    expect(feeForGas(45_000_000, { amount: 3, gas: 1000 })).toBe(168_750);
    expect(feeForGas(45_000_000, { amount: 0, gas: 1000 })).toBe(45_000);
  });
});
