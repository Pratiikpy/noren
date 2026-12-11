// Every network cost Noren shows or checks before a signature, measured on
// onyx (DECISIONS.md ADR-15 and ADR-16). The chain charges only what a
// transaction really uses; these figures carry headroom so the balance check
// never lets a user sign something their wallet cannot pay for.
//
// Two charges reach the user:
//   - the network fee: Adena simulates every transaction and sets gas wanted
//     to about 1.1 × the gas used, at the floor price of 1 ugnot per 1,000 gas;
//   - the storage deposit: 100 ugnot per byte the transaction adds to chain
//     state, locked while the data exists and returned when it is deleted.

import type { AdenaMessage } from "./tx";

/** Storage price on onyx and gnoland-1. */
export const UGNOT_PER_BYTE = 100;
/** Gas price floor on onyx and gnoland-1, which Adena pays. */
export const UGNOT_PER_KILOGAS = 1;

/**
 * Gas per message, the highest measured value × about 1.4. Measured: Tip
 * 12.7–22.9M, Pledge 23.9–27.3M, SetGoal 9.4M, OpenPage 10.4–10.7M,
 * Publish + OpenPage 19.7–21.0M, Register + home AddPackage + OpenPage 52.2M.
 */
const GAS_PER_MESSAGE: Record<string, number> = {
  Tip: 32_000_000,
  Pledge: 38_000_000,
  Refund: 30_000_000,
  Withdraw: 30_000_000,
  SetGoal: 14_000_000,
  CancelGoal: 14_000_000,
  OpenPage: 16_000_000,
  Publish: 16_000_000,
  Register: 25_000_000,
  SetPaidLink: 20_000_000,
  RemovePaidLink: 20_000_000,
  Unlock: 32_000_000,
  SetWishes: 16_000_000,
  addpkg: 35_000_000,
  /** Creating or revoking a session (auth module, no VM). */
  session: 3_000_000,
};
const GAS_DEFAULT = 32_000_000;

function messageKey(m: AdenaMessage): string {
  if (m.type === "/vm.m_addpkg") return "addpkg";
  if (m.type === "/vm.m_call") return m.value.func;
  return "session";
}

/** Gas to ask for: the sum of each message's budget. */
export function gasFor(messages: AdenaMessage[]): number {
  return messages.reduce((g, m) => g + (GAS_PER_MESSAGE[messageKey(m)] ?? GAS_DEFAULT), 0);
}

/** The network fee for messages, in ugnot. */
export function feeUgnot(messages: AdenaMessage[]): number {
  return Math.ceil((gasFor(messages) / 1000) * UGNOT_PER_KILOGAS);
}

/**
 * UTF-8 bytes of user text, with room for the markdown escaping the hub adds:
 * every escaped character gains a backslash, so text made only of them doubles.
 */
export function textBytes(s: string): number {
  return new TextEncoder().encode(s).length * 2;
}

/**
 * Storage bytes each action adds, the highest measured value plus headroom.
 * Measured: a new name 2,342; a home plus its hub page 3,147–3,206; a first tip
 * 627–1,105 (both the page's and the fan's records new: 1,105); a repeat tip
 * 62–89; a goal 1,487; a supporter's first pledge to a goal 581 (the goal's
 * pledge bucket new), a later backer 125; a publish 48–67.
 */
export const STORAGE = {
  register: 2_500,
  page: 3_400,
  /**
   * The home realm's code. gno.land charges it to the page owner when its
   * approver enables the code, a moment after the signature, and Adena does
   * not show it (ADR-19). Measured: 7,158 bytes for the page/v0 template
   * (17,681 for the template that carried its own logic).
   */
  homeCode: 7_600,
  publish: 120,
  tipFirst: 1_200,
  tipRepeat: 120,
  goal: 1_600,
  /**
   * Ema wall (hub v2 packs each chunk of 20 wishes into one string, ADR-18):
   * a wish that opens a chunk adds a tree entry; others add only their line
   * (measured 82 bytes for a one-character wish).
   */
  emaNewChunk: 900,
  emaLine: 150,
  /** A wallet's first reaction on a page adds its record (measured 497); later ones flip a bit (6). */
  reactFirst: 650,
  reactRepeat: 50,
  /** A goal's pledge record, on top of the supporter part. */
  pledgeRecord: 600,
  /**
   * The card other realms show (hub v4 SetCard), on top of its text.
   * Measured on onyx: the first set for Noren's page stored 1,093 bytes with
   * about 90 bytes of text (tx ac2c2c56…); setting it again with the same
   * text stored nothing (82c574e9…), so a later set costs about its change.
   */
  cardFirst: 1_050,
  cardRepeat: 20,
} as const;

export const storage = {
  /** Opening a page, with or without registering a new name in the same signature. */
  // The page's content is stored in the home realm's source and in its state,
  // and its header once more in the hub's card.
  claim: (registersName: boolean, contentText = "", cardText = "") =>
    STORAGE.homeCode + STORAGE.page + STORAGE.cardFirst + 2 * textBytes(contentText) + textBytes(cardText) + (registersName ? STORAGE.register : 0),
  /** Moving a page onto the current template: its code again, plus a hub page if new. */
  upgrade: (contentText = "", cardText = "") => STORAGE.homeCode + STORAGE.page + STORAGE.cardFirst + 2 * textBytes(contentText) + textBytes(cardText),
  /**
   * Publishing content: storage grows only by what the new text adds over the
   * old (measured 48–67 bytes for a small edit). Without the old text, all of it counts.
   */
  publish: (contentText: string, previousText?: string) =>
    STORAGE.publish + Math.max(0, textBytes(contentText) - (previousText === undefined ? 0 : textBytes(previousText))),
  card: (firstTime: boolean, cardText: string) => (firstTime ? STORAGE.cardFirst : STORAGE.cardRepeat) + textBytes(cardText),
  tip: (firstTime: boolean, message: string) => (firstTime ? STORAGE.tipFirst : STORAGE.tipRepeat) + textBytes(message),
  /** A pledge counts as support (like a tip) and holds a per-goal record. */
  pledge: (newSupporter: boolean, firstPledge: boolean, message: string) =>
    (newSupporter ? STORAGE.tipFirst : STORAGE.tipRepeat) + (firstPledge ? STORAGE.pledgeRecord : 0) + textBytes(message),
  goal: (title: string) => STORAGE.goal + textBytes(title),
  /** Hanging a wish; emaCount is how many the page has had, so every 20th opens a chunk. */
  ema: (emaCount: number, text: string) => (emaCount % 20 === 0 ? STORAGE.emaNewChunk : STORAGE.emaLine) + textBytes(text),
  react: (firstOnPage: boolean) => (firstOnPage ? STORAGE.reactFirst : STORAGE.reactRepeat),
  /** Measured: a first list of 2 wishes stored 1,385 bytes (one struct per wish). */
  wishes: (count: number, encoded: string) => 200 + count * 600 + textBytes(encoded),
  /** Measured: a first paid link with a 21-character label stored 1,081 bytes. */
  paidLink: (label: string) => 1_200 + textBytes(label),
  /** An unlock counts as support and records the wallet per link. */
  unlock: (newSupporter: boolean) => (newSupporter ? STORAGE.tipFirst : STORAGE.tipRepeat) + STORAGE.pledgeRecord,
};

/** The deposit for a number of bytes, in ugnot. */
export function depositUgnot(bytes: number): number {
  return bytes * UGNOT_PER_BYTE;
}
