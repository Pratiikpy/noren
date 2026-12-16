// A page's history, as Studio shows it: every hub event for the page, read
// from the tx-indexer, then summed and checked against the hub's own totals on
// chain (F22). Pure functions only; fetching lives in server/history.ts.

import { config } from "./config";

/** One indexer transaction, in the shape server/history.ts asks for. */
export type IndexedTx = {
  hash: string;
  block_height: number;
  messages: { value: { func?: string; caller?: string; args?: string[] | null } }[];
  response: { events: ({ type?: string; pkg_path?: string; attrs?: { key: string; value: string }[] } | null)[] };
};

export type ActivityKind = "tip" | "pledge" | "unlock" | "refund" | "withdraw" | "goal" | "ema" | "react";

export type Activity = {
  kind: ActivityKind;
  /** The wallet that acted (the owner for goal and withdraw). */
  fan: string;
  ugnot: number;
  height: number;
  /** Unix seconds of the block, when known. */
  time: number | null;
  hash: string;
  /** The event's position in its transaction, so two events in one transaction stay apart. */
  event: number;
  /** What the fan wrote with a tip, pledge or wish. */
  message: string;
  /** The hub version the event happened on (hub/v5 is 5), when known. */
  hub?: number;
  goal?: number;
  link?: string;
  reaction?: string;
};

const EVENT_KIND: Record<string, ActivityKind> = {
  Tip: "tip",
  Pledge: "pledge",
  Unlock: "unlock",
  Refunded: "refund",
  GoalWithdrawn: "withdraw",
  GoalSet: "goal",
  Ema: "ema",
  React: "react",
};

/**
 * The hub call that carries the words of an event: a fan's message is the
 * call's last argument (Pledge gained a goal number before it in hub/v5), and
 * a goal's title is SetGoal's first.
 */
const MESSAGE_FUNC: Partial<Record<ActivityKind, string>> = { tip: "Tip", pledge: "Pledge", ema: "HangEma", goal: "SetGoal" };

function wordsOf(kind: ActivityKind, args: string[] | null | undefined): string {
  if (!args?.length) return "";
  return kind === "goal" ? args[0] : args[args.length - 1];
}

function hexHash(h: string): string {
  if (/^[0-9a-f]{64}$/i.test(h)) return h.toLowerCase();
  try {
    return Array.from(atob(h), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("");
  } catch {
    return h;
  }
}

/**
 * Which hub rules a hub path follows: the configured generation for the current
 * hub when one is set (mainnet's hub/v1 follows hub/v6), otherwise the version
 * in the path, e.g. 5 for .../hub/v5 (0 when it has none).
 */
export function hubVersion(hubPath: string): number {
  if (hubPath === config.hubPath && config.hubGeneration > 0) return config.hubGeneration;
  const m = /\/hub\/v(\d+)$/.exec(hubPath);
  return m ? Number(m[1]) : 0;
}

/** Turns indexer transactions into the page's activity, oldest first. */
export function toActivity(txs: IndexedTx[], hubPath: string, page: string): Activity[] {
  const out: Activity[] = [];
  const hub = hubVersion(hubPath);
  for (const tx of txs) {
    const calls = tx.messages.map((m) => m.value).filter((v) => v.func);
    for (const [event, e] of tx.response.events.entries()) {
      if (!e?.type || e.pkg_path !== hubPath) continue;
      const kind = EVENT_KIND[e.type];
      if (!kind) continue;
      const a = Object.fromEntries((e.attrs ?? []).map((x) => [x.key, x.value]));
      if (a.page !== page) continue;
      const func = MESSAGE_FUNC[kind];
      // SetGoal is the owner's own call and names no page; the others name the page first.
      const call = func ? calls.find((c) => c.func === func && (kind === "goal" || c.args?.[0] === page)) : undefined;
      out.push({
        kind,
        fan: a.fan ?? calls[0]?.caller ?? page,
        ugnot: Number(a.ugnot ?? 0) || 0,
        height: tx.block_height,
        time: null,
        hash: hexHash(tx.hash),
        event,
        message: wordsOf(kind, call?.args),
        ...(hub ? { hub } : {}),
        ...(a.goal ? { goal: Number(a.goal) } : {}),
        ...(a.link ? { link: a.link } : {}),
        ...(a.kind ? { reaction: a.kind } : {}),
      });
    }
  }
  return out.sort((x, y) => x.height - y.height);
}

/** Money that came in: tips, pledges and unlocks (refunds go back out). */
export function isIncome(a: Activity): boolean {
  return a.kind === "tip" || a.kind === "pledge" || a.kind === "unlock";
}

/**
 * Where the money came from in a window. goal is the pledges the page keeps:
 * a refund comes off the pledges the same backer made to the same goal in
 * the same window, so a window never shows money that went back out, and a
 * refund of an older pledge does not reach into a newer window. refunded is
 * what was taken off.
 */
export type Sources = { tips: number; goal: number; paid: number; refunded: number; counts: { tips: number; goal: number; paid: number } };

/** Where the money came from since a time (null: all time). */
export function sources(acts: Activity[], since: number | null): Sources {
  const s: Sources = { tips: 0, goal: 0, paid: 0, refunded: 0, counts: { tips: 0, goal: 0, paid: 0 } };
  const pledged = new Map<string, number>(); // "<fan>|<goal>" -> pledged in this window, not yet refunded
  for (const a of acts) {
    if (since !== null && (a.time === null || a.time < since)) continue;
    if (a.kind === "tip") {
      s.tips += a.ugnot;
      s.counts.tips++;
    } else if (a.kind === "pledge") {
      s.goal += a.ugnot;
      s.counts.goal++;
      const k = `${a.fan}|${a.goal ?? 0}`;
      pledged.set(k, (pledged.get(k) ?? 0) + a.ugnot);
    } else if (a.kind === "unlock") {
      s.paid += a.ugnot;
      s.counts.paid++;
    } else if (a.kind === "refund") {
      const k = `${a.fan}|${a.goal ?? 0}`;
      const back = Math.min(a.ugnot, pledged.get(k) ?? 0);
      pledged.set(k, (pledged.get(k) ?? 0) - back);
      s.goal -= back;
      s.refunded += back;
    }
  }
  return s;
}

export type Supporter = { fan: string; firstHeight: number; firstTime: number | null; lastHeight: number; totalUgnot: number; payments: number; kinds: string[] };

/** Everyone who paid the page, the way the hub counts supporters: a first tip, pledge or unlock. */
export function supporters(acts: Activity[]): Supporter[] {
  const by = new Map<string, Supporter>();
  // Since hub/v5 a pledge taken back stops counting as support (ADR-38): a fan
  // whose only payments there were pledges, all taken back, is not a supporter.
  // On earlier hubs any payment counted for good.
  const lasting = new Set<string>();
  const held = new Map<string, number>(); // fan|hub|goal -> pledge still held, hub v5+
  for (const a of acts) {
    if (a.kind === "tip" || a.kind === "unlock" || (a.kind === "pledge" && (a.hub ?? 0) < 5)) lasting.add(a.fan);
    if ((a.kind === "pledge" || a.kind === "refund") && (a.hub ?? 0) >= 5) {
      const k = `${a.fan}|${a.hub}|${a.goal ?? 0}`;
      held.set(k, (held.get(k) ?? 0) + (a.kind === "pledge" ? a.ugnot : -a.ugnot));
    }
  }
  for (const [k, v] of held) if (v > 0) lasting.add(k.split("|")[0]);
  for (const a of acts) {
    // A refund takes the pledge back, so the supporter's total is what stayed.
    if (a.kind === "refund") {
      const r = by.get(a.fan);
      if (r) r.totalUgnot = Math.max(0, r.totalUgnot - a.ugnot);
      continue;
    }
    if (!isIncome(a)) continue;
    const s = by.get(a.fan) ?? { fan: a.fan, firstHeight: a.height, firstTime: a.time, lastHeight: a.height, totalUgnot: 0, payments: 0, kinds: [] };
    s.lastHeight = Math.max(s.lastHeight, a.height);
    s.totalUgnot += a.ugnot;
    s.payments++;
    if (!s.kinds.includes(a.kind)) s.kinds.push(a.kind);
    by.set(a.fan, s);
  }
  return [...by.values()].filter((s) => lasting.has(s.fan)).sort((x, y) => y.totalUgnot - x.totalUgnot || x.firstHeight - y.firstHeight);
}

function csvCell(v: string | number): string {
  const s = String(v);
  // Quote everything, double inner quotes, and defuse spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Supporters as CSV, ready for a spreadsheet. */
export function supportersCsv(list: Supporter[], names: Record<string, string>): string {
  const head = ["address", "gno.land name", "total GNOT (after refunds)", "payments", "kinds", "first block", "first date (UTC)", "last block"];
  const rows = list.map((s) => [
    s.fan,
    names[s.fan] ?? "",
    (s.totalUgnot / 1e6).toString(),
    s.payments,
    s.kinds.join(" "),
    s.firstHeight,
    s.firstTime ? new Date(s.firstTime * 1000).toISOString().slice(0, 10) : "",
    s.lastHeight,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

export type ChainTotals = { tippedUgnot: number; supporters: number; goals: { id: number; raisedUgnot: number; refundedUgnot: number }[] };

/**
 * Checks the indexer's history against the hub's totals on chain. A
 * difference means the indexer is behind (or missed something), and Studio
 * says so instead of showing numbers that disagree with the chain.
 */
export function reconcile(acts: Activity[], chain: ChainTotals, hub = 0): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const tipped = acts.filter((a) => a.kind === "tip" || a.kind === "unlock").reduce((t, a) => t + a.ugnot, 0);
  if (tipped !== chain.tippedUgnot) problems.push(`tips and unlocks: indexer ${tipped}, chain ${chain.tippedUgnot}`);
  // From hub/v6 a page's count carries supporters from earlier hubs and leaves
  // out fans an earlier hub already counted (ADR-40), so one hub's events
  // cannot account for it; the money checks below still hold.
  if (hub < 6) {
    const fans = supporters(acts).length;
    if (fans !== chain.supporters) problems.push(`supporters: indexer ${fans}, chain ${chain.supporters}`);
  }
  for (const g of chain.goals) {
    const raised = acts.filter((a) => a.kind === "pledge" && a.goal === g.id).reduce((t, a) => t + a.ugnot, 0);
    const refunded = acts.filter((a) => a.kind === "refund" && a.goal === g.id).reduce((t, a) => t + a.ugnot, 0);
    if (raised !== g.raisedUgnot) problems.push(`goal ${g.id} pledges: indexer ${raised}, chain ${g.raisedUgnot}`);
    if (refunded !== g.refundedUgnot) problems.push(`goal ${g.id} refunds: indexer ${refunded}, chain ${g.refundedUgnot}`);
  }
  return { ok: problems.length === 0, problems };
}
