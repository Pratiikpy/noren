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
 * Gas per message, the highest measured value × about 1.4. Measured on hub
 * v4: Tip 12.7–22.9M, Pledge 23.9–27.3M, Publish + OpenPage 19.7–21.0M,
 * Register + home AddPackage + OpenPage 52.2M. On hub v5 (2026-12-11): SetGoal
 * 11.5–12.4M, OpenPage 11.9M, Tip 15.7–17.7M, Pledge 11.1–19.8M, Refund 20.6M,
 * Unlock 15.8M, HangEma 15.9–18.3M, SetWishes 11.1M, SetPaidLink 10.8M,
 * SetCard 10.5M, React 9.5M, CancelGoal 6.8M. On hub v6 (2026-12-11), which
 * asks hub v5, v4 and v3 whether a new supporter was already one: a first tip
 * 30.8M, a first pledge with a message 38.4M, a first unlock 35.8M, a
 * visitor's wish 28.9M, a refund 22.7M, OpenPage carrying a moved page 37.1M,
 * SetGoal 11.6M, Withdraw 8.7M (hub v5). Owner and community calls on hub v6
 * (journey J7/J8 through Adena, 2026-12-11): HangEma 19.5M, React 10.3M,
 * PinEma 14.7M, HideEma 16.4M, SetEmaWall 7.3M; a home realm's Publish with
 * SetBlocks 19.1M.
 */
const GAS_PER_MESSAGE: Record<string, number> = {
  Tip: 45_000_000,
  Pledge: 55_000_000,
  Refund: 32_000_000,
  Withdraw: 30_000_000,
  SetGoal: 18_000_000,
  CancelGoal: 14_000_000,
  OpenPage: 55_000_000,
  Publish: 16_000_000,
  Register: 25_000_000,
  SetPaidLink: 20_000_000,
  RemovePaidLink: 20_000_000,
  Unlock: 50_000_000,
  SetWishes: 16_000_000,
  HangEma: 42_000_000,
  // Owner and community calls with no supporter lookup, measured on hub v6
  // (above); a wish moves between the wall's packed chunks, so pinning and
  // hiding cost more than a reaction.
  React: 16_000_000,
  SetCard: 16_000_000,
  PinEma: 21_000_000,
  HideEma: 23_000_000,
  SetEmaWall: 16_000_000,
  SetBlocks: 16_000_000,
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

/** The network fee for messages at the floor price, in ugnot (what Noren shows before signing). */
export function feeUgnot(messages: AdenaMessage[]): number {
  return Math.ceil((gasFor(messages) / 1000) * UGNOT_PER_KILOGAS);
}

/** The chain's gas price: amount ugnot per gas units (auth/gasprice). */
export type GasPrice = { amount: number; gas: number };

/**
 * The fee to offer for gasWanted. The chain admits a transaction only if its
 * fee covers the live block price, which rises when blocks are busy, and it
 * keeps the whole fee offered. So: the floor while the block price is at the
 * floor, and 1.25 times the block price when it is above, which leaves room for
 * it to rise again before the next block.
 */
export function feeForGas(gasWanted: number, live?: GasPrice | null): number {
  const floor = (gasWanted / 1000) * UGNOT_PER_KILOGAS;
  if (!live || live.gas <= 0 || live.amount <= 0) return Math.ceil(floor);
  const atLive = (gasWanted * live.amount) / live.gas;
  return Math.ceil(atLive > floor ? atLive * 1.25 : floor);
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
 * Measured on hub v4: a new name 2,342; a home plus its hub page 3,147–3,206;
 * a first tip 627–1,105 (both the page's and the fan's records new: 1,105); a
 * repeat tip 62–89; a supporter's first pledge to a goal 581 (the goal's
 * pledge bucket new), a later backer 125; a publish 48–67. On hub v5
 * (2026-12-11, txs in DECISIONS.md ADR-39): OpenPage 3,534; a goal 1,935; a
 * first tip 628, a repeat 62; a first reaction 491; a later wallet's wish 150;
 * a second pledge 104, a backer's first pledge 576; SetWishes (2) 1,370;
 * SetPaidLink 1,061; Unlock 694; the first SetCard 1,055; a refund frees 166.
 * Any of them can also grow the storage index (indexGrowth below).
 */
export const STORAGE = {
  register: 2_500,
  page: 3_800,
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
  goal: 2_100,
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
  /**
   * Room for gno.land's storage index growing under a write. The hub keeps its
   * records in B+ trees, and now and then an insert starts a new tree node,
   * which stores several KB at once. Measured on hub v5: a page's first goal
   * stored 6,229 bytes (1,935 otherwise), a first pledge to a goal 6,113 (576),
   * a page's first wish 5,523 (150). Every deposit cap, balance check and
   * "at most" figure includes this, so such a write is never refused for lack
   * of deposit and never costs more than Noren said it could.
   */
  indexGrowth: 7_000,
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
  /** A new wall chunk's tree entry, without its lines (a moved page's carried wishes). */
  emaChunk: STORAGE.emaNewChunk,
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

/** The most a write can lock: its estimate plus room for the storage index to grow. */
export function worstDepositUgnot(bytes: number): number {
  return depositUgnot(bytes + STORAGE.indexGrowth);
}
