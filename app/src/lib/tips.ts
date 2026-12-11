// The rules of a tip, as the hub enforces them (r/hub/v6 Tip): at least
// 0.01 GNOT, a one-line public message of at most 120 characters, never to
// your own page. Checking them here lets the sheet explain a problem before
// Adena opens, instead of after the chain refuses.

import { depositUgnot, feeUgnot, storage, worstDepositUgnot } from "./costs";
import { checkLine, gnot, HUB, LIMITS, parseGnot } from "./gno";
import { tip } from "./tx";

export const QUANTITIES = [1, 3, 5] as const;

export type TipChoice = { quantity: number; custom: string };

/** The ugnot a choice sends, or null when the custom amount is not a number. */
export function tipUgnot(choice: TipChoice, priceUgnot: number): number | null {
  if (choice.custom.trim() !== "") return parseGnot(choice.custom);
  return choice.quantity * priceUgnot;
}

/** The storage deposit a tip locks, in ugnot (measured, costs.ts). */
export function tipDepositUgnot(firstTime: boolean, message: string): number {
  return depositUgnot(storage.tip(firstTime, message));
}

/** The network fee for one tip, in ugnot (the gas budget at the floor price). */
export function tipFeeUgnot(): number {
  return feeUgnot([tip("", "", 0, "")]);
}

/** What a fan usually pays on top of the tip: the fee and the deposit. */
export function tipUsualUgnot(firstTime: boolean, message = ""): number {
  return feeUgnot([tip("", "", 0, "")]) + tipDepositUgnot(firstTime, message);
}

/** The most a fan can pay on top of the tip, if the storage index grows under it. */
export function tipCostUgnot(firstTime: boolean, message = ""): number {
  return feeUgnot([tip("", "", 0, "")]) + worstDepositUgnot(storage.tip(firstTime, message));
}

export type TipCheck = { ok: true; ugnot: number } | { ok: false; reason: string };

export function checkTip(args: {
  choice: TipChoice;
  priceUgnot: number;
  message: string;
  fan: string;
  owner: string;
  balanceUgnot: number;
  firstTime: boolean;
}): TipCheck {
  const { choice, priceUgnot, message, fan, owner, balanceUgnot, firstTime } = args;
  if (fan === owner) return { ok: false, reason: "This is your own page. Share it, and your fans' tips land here." };
  const ugnot = tipUgnot(choice, priceUgnot);
  if (ugnot === null) return { ok: false, reason: "Type an amount in GNOT, like 2 or 0.5." };
  if (ugnot < HUB.minUgnot) return { ok: false, reason: `The smallest tip is ${gnot(HUB.minUgnot)} GNOT.` };
  if (message !== "") {
    const bad = checkLine(message, LIMITS.message);
    if (bad) return { ok: false, reason: bad };
  }
  const needed = ugnot + tipCostUgnot(firstTime, message);
  if (balanceUgnot < needed) {
    return {
      ok: false,
      reason: `Not enough GNOT: this needs ${gnot(needed)} GNOT with the network fee, and your wallet holds ${gnot(balanceUgnot)} GNOT.`,
    };
  }
  return { ok: true, ugnot };
}
