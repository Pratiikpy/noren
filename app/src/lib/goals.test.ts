import { describe, expect, it } from "vitest";

import { acceptsPledges, canRefund, checkGoalDraft, checkPledge, daysToGoalBlocks, ownerGoalActions } from "./goals";
import type { Goal } from "./views";

const goal = (status: Goal["status"], deadline = 1_000): Goal => ({
  id: 1, title: "Tablet", targetUgnot: 10_000_000, raisedUgnot: 0, refundedUgnot: 0, backers: 0, largestUgnot: 0, deadline, status,
});

describe("checkGoalDraft (hub SetGoal rules)", () => {
  it("turns days into blocks at the chain's block time", () => {
    expect(daysToGoalBlocks(1, 4.4)).toBe(19_636);
    const r = checkGoalDraft({ title: "New tablet", target: "50", days: "14" }, 4.4);
    expect(r).toEqual({ ok: true, title: "New tablet", targetUgnot: 50_000_000, blocks: 274_909 });
  });
  it("refuses an empty, multi-line or long title", () => {
    expect(checkGoalDraft({ title: " ", target: "1", days: "1" }, 4.4)).toMatchObject({ ok: false, field: "title" });
    expect(checkGoalDraft({ title: "a\nb", target: "1", days: "1" }, 4.4)).toMatchObject({ ok: false, field: "title" });
    expect(checkGoalDraft({ title: "x".repeat(61), target: "1", days: "1" }, 4.4)).toMatchObject({ ok: false, field: "title" });
  });
  it("refuses a target under 0.01 GNOT or not a number", () => {
    expect(checkGoalDraft({ title: "t", target: "0.001", days: "1" }, 4.4)).toMatchObject({ ok: false, field: "target" });
    expect(checkGoalDraft({ title: "t", target: "ten", days: "1" }, 4.4)).toMatchObject({ ok: false, field: "target" });
  });
  it("keeps the length between 100 and 3,600,000 blocks", () => {
    expect(checkGoalDraft({ title: "t", target: "1", days: "0.001" }, 4.4)).toMatchObject({ ok: false, field: "days" });
    expect(checkGoalDraft({ title: "t", target: "1", days: "200" }, 4.4)).toMatchObject({ ok: false, field: "days" });
    expect(checkGoalDraft({ title: "t", target: "1", days: "183" }, 4.4).ok).toBe(true);
  });
});

describe("goal states", () => {
  it("takes pledges while open or succeeded, until the deadline", () => {
    expect(acceptsPledges(goal("open"), 1_000)).toBe(true);
    expect(acceptsPledges(goal("succeeded"), 999)).toBe(true);
    expect(acceptsPledges(goal("open"), 1_001)).toBe(false);
    expect(acceptsPledges(goal("cancelled"), 10)).toBe(false);
  });
  it("lets the owner act only where the hub allows", () => {
    expect(ownerGoalActions(null)).toEqual({ canSetNew: true, canCancel: false, canWithdraw: false });
    expect(ownerGoalActions(goal("open"))).toEqual({ canSetNew: false, canCancel: true, canWithdraw: false });
    expect(ownerGoalActions(goal("succeeded"))).toEqual({ canSetNew: false, canCancel: false, canWithdraw: true });
    expect(ownerGoalActions(goal("failed")).canSetNew).toBe(true);
  });
  it("refunds only a missed or cancelled goal, only to a backer", () => {
    expect(canRefund(goal("failed"), 5)).toBe(true);
    expect(canRefund(goal("cancelled"), 5)).toBe(true);
    expect(canRefund(goal("failed"), 0)).toBe(false);
    expect(canRefund(goal("succeeded"), 5)).toBe(false);
  });
});

describe("checkPledge", () => {
  const base = { amount: "2", message: "", goal: goal("open"), height: 10, fan: "g1fan", owner: "g1owner", balanceUgnot: 100_000_000, newSupporter: true, firstPledge: true };
  it("accepts an ordinary pledge", () => {
    expect(checkPledge(base)).toEqual({ ok: true, ugnot: 2_000_000 });
  });
  it("refuses the owner, a closed goal, tiny amounts and a short balance", () => {
    expect(checkPledge({ ...base, fan: "g1owner" }).ok).toBe(false);
    expect(checkPledge({ ...base, height: 2_000 }).ok).toBe(false);
    expect(checkPledge({ ...base, amount: "0.001" }).ok).toBe(false);
    expect(checkPledge({ ...base, balanceUgnot: 2_000_000 }).ok).toBe(false);
  });
});
