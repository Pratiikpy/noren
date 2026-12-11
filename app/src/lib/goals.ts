// The rules of an all-or-nothing goal, as the hub enforces them (r/hub/v6:
// SetGoal, Pledge, CancelGoal, Withdraw, Refund). Checking them here lets the
// app explain a problem before Adena opens, instead of after the chain
// refuses.
//
//   open       raised < target and the deadline has not passed: pledges welcome
//   succeeded  raised ≥ target: still takes pledges until the deadline; the
//              owner can withdraw everything, once
//   failed     the deadline passed short of the target: each backer refunds
//   cancelled  the owner closed it early: each backer refunds
//   withdrawn  the owner took the money: the goal is finished

import { depositUgnot, feeUgnot, storage, worstDepositUgnot } from "./costs";
import { checkLine, gnot, HUB, LIMITS, parseGnot } from "./gno";
import { pledge } from "./tx";
import type { Goal } from "./views";

/** A goal lasts between these many blocks (hub MinGoalBlocks, MaxGoalBlocks). */
export const GOAL_BLOCKS = { min: 100, max: 3_600_000 } as const;

export function daysToGoalBlocks(days: number, blockSeconds: number): number {
  return Math.round((days * 86_400) / blockSeconds);
}

export type GoalDraft = { title: string; target: string; days: string };

export type GoalDraftCheck =
  | { ok: true; title: string; targetUgnot: number; blocks: number }
  | { ok: false; field: "title" | "target" | "days"; reason: string };

export function checkGoalDraft(d: GoalDraft, blockSeconds: number): GoalDraftCheck {
  const title = d.title.trim();
  const bad = checkLine(title, LIMITS.goal);
  if (bad) return { ok: false, field: "title", reason: title ? bad : "Give your goal a short title." };
  const targetUgnot = parseGnot(d.target);
  if (targetUgnot === null) return { ok: false, field: "target", reason: "Type the target in GNOT, like 50 or 12.5." };
  if (targetUgnot < HUB.minUgnot) return { ok: false, field: "target", reason: `The smallest goal is ${gnot(HUB.minUgnot)} GNOT.` };
  const days = Number(d.days);
  if (!Number.isFinite(days) || days <= 0) return { ok: false, field: "days", reason: "Choose how many days the goal runs." };
  const blocks = daysToGoalBlocks(days, blockSeconds);
  if (blocks < GOAL_BLOCKS.min) return { ok: false, field: "days", reason: "A goal runs for at least about 8 minutes." };
  if (blocks > GOAL_BLOCKS.max) {
    const maxDays = Math.floor((GOAL_BLOCKS.max * blockSeconds) / 86_400);
    return { ok: false, field: "days", reason: `A goal runs for at most ${maxDays} days.` };
  }
  return { ok: true, title, targetUgnot, blocks };
}

/** Whether a goal still takes pledges at a block height (hub acceptsPledges). */
export function acceptsPledges(goal: Goal, height: number): boolean {
  return (goal.status === "open" || goal.status === "succeeded") && height <= goal.deadline;
}

/** What the owner can do with their latest goal. */
export function ownerGoalActions(goal: Goal | null) {
  const s = goal?.status;
  return {
    /** A new goal needs the last one finished: not open, not succeeded. */
    canSetNew: !goal || s === "failed" || s === "cancelled" || s === "withdrawn" || s === "unclaimed",
    canCancel: s === "open",
    canWithdraw: s === "succeeded",
  };
}

/** Whether a backer can take their pledge back from a goal. */
export function canRefund(goal: Goal, pledgedUgnot: number): boolean {
  return isClosedWithRefunds(goal.status) && pledgedUgnot > 0;
}

/** Closed states in which backers take their pledges back. */
export function isClosedWithRefunds(status: Goal["status"]): boolean {
  return status === "failed" || status === "cancelled" || status === "unclaimed";
}

export type PledgeCheck = { ok: true; ugnot: number } | { ok: false; reason: string };

export function checkPledge(args: {
  amount: string;
  message: string;
  goal: Goal;
  height: number;
  fan: string;
  owner: string;
  balanceUgnot: number;
  newSupporter: boolean;
  firstPledge: boolean;
}): PledgeCheck {
  const { amount, message, goal, height, fan, owner, balanceUgnot, newSupporter, firstPledge } = args;
  if (fan === owner) return { ok: false, reason: "This is your own goal. Share it, and your fans' pledges land here." };
  if (!acceptsPledges(goal, height)) return { ok: false, reason: "This goal no longer takes pledges." };
  const ugnot = parseGnot(amount);
  if (ugnot === null) return { ok: false, reason: "Type an amount in GNOT, like 2 or 0.5." };
  if (ugnot < HUB.minUgnot) return { ok: false, reason: `The smallest pledge is ${gnot(HUB.minUgnot)} GNOT.` };
  if (message !== "") {
    const bad = checkLine(message, LIMITS.message);
    if (bad) return { ok: false, reason: bad };
  }
  const needed = ugnot + pledgeCostUgnot(newSupporter, firstPledge, message);
  if (balanceUgnot < needed) {
    return { ok: false, reason: `Not enough GNOT: this needs ${gnot(needed)} GNOT with the network fee, and your wallet holds ${gnot(balanceUgnot)} GNOT.` };
  }
  return { ok: true, ugnot };
}

/** The network fee and storage deposit a pledge usually costs on top of the pledge. */
export function pledgeUsualUgnot(newSupporter: boolean, firstPledge: boolean, message = ""): number {
  return feeUgnot([pledge("", "", 1, 0, "")]) + depositUgnot(storage.pledge(newSupporter, firstPledge, message));
}

/** The most a pledge can cost on top of the pledge, if the storage index grows under it. */
export function pledgeCostUgnot(newSupporter: boolean, firstPledge: boolean, message = ""): number {
  return feeUgnot([pledge("", "", 1, 0, "")]) + worstDepositUgnot(storage.pledge(newSupporter, firstPledge, message));
}
