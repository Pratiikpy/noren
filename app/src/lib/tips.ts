// The rules of a tip, as the hub enforces them (r/hub/v1 Tip): at least
// 0.01 GNOT, a one-line public message of at most 120 characters, never to
// your own page. Checking them here lets the sheet explain a problem before
// Adena opens, instead of after the chain refuses.

import { checkLine, gnot, HUB, LIMITS, parseGnot } from "./gno";
import { feeFor, tip } from "./tx";

/** Storage price on onyx and gnoland-1: 100 ugnot per byte. */
const UGNOT_PER_BYTE = 100;

/**
 * Bytes of storage a tip leaves, measured on onyx with hub v1
 * (DECISIONS.md ADR-15): a fan's first payment to a page adds about 690 bytes
 * (the supporter line, the seal record and a recent-supporters line), a
 * repeat about 90. The message is stored in the recent-supporters line, and
 * escaping can grow it, so it counts at 1.25 bytes per UTF-8 byte. The
 * estimates carry headroom; the chain charges only what is stored.
 */
export function tipStorageBytes(firstTime: boolean, message: string): number {
  const base = firstTime ? 750 : 120;
  return base + Math.ceil(new TextEncoder().encode(message).length * 1.25);
}

export const QUANTITIES = [1, 3, 5] as const;

export type TipChoice = { quantity: number; custom: string };

/** The ugnot a choice sends, or null when the custom amount is not a number. */
export function tipUgnot(choice: TipChoice, priceUgnot: number): number | null {
  if (choice.custom.trim() !== "") return parseGnot(choice.custom);
  return choice.quantity * priceUgnot;
}

/** The storage deposit a tip locks, in ugnot. */
export function tipDepositUgnot(firstTime: boolean, message: string): number {
  return tipStorageBytes(firstTime, message) * UGNOT_PER_BYTE;
}

/** The network cost a fan pays on top of the tip: the fee and the deposit. */
export function tipCostUgnot(firstTime: boolean, message = ""): number {
  const { gasFee } = feeFor([tip("", "", 0, "")]);
  return gasFee + tipDepositUgnot(firstTime, message);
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
      reason: `This needs ${gnot(needed)} GNOT with the network fee, and your wallet holds ${gnot(balanceUgnot)} GNOT.`,
    };
  }
  return { ok: true, ugnot };
}
