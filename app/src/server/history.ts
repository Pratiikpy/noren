import "server-only";

// A page's history for Studio: every hub event whose "page" is the owner,
// from the tx-indexer (filtered by event attribute, so only this page's
// transactions come back), with each block's time, and checked against the
// hub's totals on chain. A page that moved from an earlier hub version
// (ADR-28) keeps its earlier history: each hub it has lived on is read and
// checked against that hub's own totals, then the two are merged in block
// order. Cached for 15 seconds per page.

import { cacheLife } from "next/cache";

import { hubVersion, reconcile, supporters, toActivity, type Activity, type ChainTotals } from "@/lib/activity";
import { getGoal, getHubPageAt, nameOf } from "@/lib/chain";
import { config } from "@/lib/config";
import { isAddress } from "@/lib/gno";

import { ServiceError } from "./errors";
import { blockTimes, hubTransactions, newestHubTransactions } from "./indexer";

/** A hub's totals for page, or null when the page never opened on that hub. */
async function chainTotals(hubPath: string, page: string): Promise<ChainTotals | null> {
  const hub = await getHubPageAt(hubPath, page).catch((e: unknown) => {
    if (/package not found|invalid package path/i.test(e instanceof Error ? e.message : String(e))) return null;
    throw e;
  });
  if (!hub) return null;
  // Every goal at once (PERF-18): the reads are independent.
  const read = await Promise.all(Array.from({ length: hub.goals }, (_, i) => getGoal(page, i + 1, hubPath)));
  const goals = read.flatMap((g, i) => (g ? [{ id: i + 1, raisedUgnot: g.raisedUgnot, refundedUgnot: g.refundedUgnot }] : []));
  return { tippedUgnot: hub.tippedUgnot, supporters: hub.supporters, goals };
}

/** gno.land names, shared across pages for ten minutes. */
const NAME_MS = 10 * 60_000;
const NAME_ENTRIES = 5_000;
/** Names looked up for one history at most; the rest show as short addresses. */
const NAMES_PER_HISTORY = 500;
const NAME_LOOKUPS_AT_ONCE = 8;
const nameCache = new Map<string, { at: number; name: string }>();

async function namesOf(addrs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const missing: string[] = [];
  for (const a of addrs.slice(0, NAMES_PER_HISTORY)) {
    const hit = nameCache.get(a);
    if (hit && Date.now() - hit.at < NAME_MS) out[a] = hit.name;
    else missing.push(a);
  }
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(NAME_LOOKUPS_AT_ONCE, missing.length) }, async () => {
      while (next < missing.length) {
        const a = missing[next++];
        const name = await nameOf(a).catch(() => "");
        if (nameCache.size >= NAME_ENTRIES) nameCache.delete(nameCache.keys().next().value as string);
        nameCache.set(a, { at: Date.now(), name });
        out[a] = name;
      }
    }),
  );
  return out;
}

export type History = {
  page: string;
  activity: Activity[];
  /** Distinct supporters across every hub the page has lived on, from the history itself. */
  supporters: number;
  /**
   * The count the page itself shows (its newest hub). Lower than supporters
   * only for a page that moved from hubs before v6: each of those counted just
   * its own supporters, and v6 started from the largest count (ADR-44).
   */
  onPage: number;
  /** The hub versions this history was read from, current first. */
  hubs: string[];
  names: Record<string, string>;
  check: { ok: boolean; problems: string[] };
  readAt: number;
};

async function readHistory(page: string): Promise<History> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 15, expire: 300 });
  const hubs = [config.hubPath, ...config.previousHubPaths];
  const perHub = await Promise.all(
    hubs.map(async (hubPath) => {
      const totals = await chainTotals(hubPath, page);
      if (!totals) return null;
      const read = await hubTransactions({ page, after: 0, hubPath });
      // Too long to read whole: keep the newest part too, so recent activity and
      // the last 30 days are never what is missing (FEAT-11).
      if (read.through !== Number.MAX_SAFE_INTEGER) {
        const newest = await newestHubTransactions({ page, after: read.through, hubPath });
        const seen = new Set(read.txs.map((t) => t.hash));
        const txs = [...read.txs, ...newest.txs.filter((t) => !seen.has(t.hash))];
        const gap = newest.from > read.through + 1 ? { from: read.through + 1, to: newest.from - 1 } : null;
        return { hubPath, totals, through: gap ? read.through : Number.MAX_SAFE_INTEGER, gap, acts: toActivity(txs, hubPath, page) };
      }
      return { hubPath, totals, through: read.through, gap: null, acts: toActivity(read.txs, hubPath, page) };
    }),
  );
  const found = perHub.filter((h): h is NonNullable<typeof h> => h !== null);
  // A page still on an earlier hub has its history there; only a wallet on no hub at all has none.
  if (found.length === 0) throw new ServiceError(404, "This wallet has no page on the Noren hub.");
  const problems: string[] = [];
  let complete = true;
  for (const h of found) {
    const label = found.length > 1 ? `${h.hubPath.split("/").pop()}: ` : "";
    const check = reconcile(h.acts, h.totals, hubVersion(h.hubPath));
    problems.push(...check.problems.map((p) => label + p));
    if (h.gap) problems.push(`${label}history between blocks ${h.gap.from} and ${h.gap.to} was not read (too long); totals come from the chain`);
    complete = complete && check.ok && h.through === Number.MAX_SAFE_INTEGER;
  }
  const acts = found.flatMap((h) => h.acts).sort((a, b) => a.height - b.height || a.event - b.event);
  const times = await blockTimes(acts.map((a) => a.height));
  const activity = acts.map((a) => ({ ...a, time: times.get(a.height) ?? null }));
  const fans = [...new Set(activity.map((a) => a.fan))];
  const names = await namesOf(fans);
  // Everyone the history shows paying (and keeping it paid), across every hub.
  // From hub/v6 the page's own count can start below that for a page that moved
  // (ADR-44), never above it: a count above means the history is missing someone.
  const union = supporters(activity).length;
  const onPage = found[0].totals.supporters;
  if (hubVersion(found[0].hubPath) >= 6 && onPage > union) {
    problems.push(`supporters: the page counts ${onPage}, the history finds ${union}`);
    complete = false;
  }
  return {
    page, activity, supporters: complete ? union : Math.max(union, onPage), onPage, hubs: found.map((h) => h.hubPath), names,
    check: { ok: complete, problems }, readAt: Math.floor(Date.now() / 1000),
  };
}

export async function history(page: unknown): Promise<History> {
  if (typeof page !== "string" || !isAddress(page)) throw new ServiceError(400, "Send the page's g1 address.");
  return readHistory(page);
}
