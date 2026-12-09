import "server-only";

// A page's history for Studio: every hub event whose "page" is the owner,
// from the tx-indexer (filtered by event attribute, so only this page's
// transactions come back), with each block's time, and checked against the
// hub's totals on chain. Cached for 15 seconds per page.

import { cacheLife } from "next/cache";

import { reconcile, toActivity, type Activity, type ChainTotals } from "@/lib/activity";
import { getGoal, getHubPage, nameOf } from "@/lib/chain";
import { config } from "@/lib/config";
import { isAddress } from "@/lib/gno";

import { ServiceError } from "./errors";
import { blockTimes, hubTransactions } from "./indexer";

async function chainTotals(page: string): Promise<ChainTotals> {
  const hub = await getHubPage(page);
  if (!hub) throw new ServiceError(404, "This wallet has no page on the Noren hub.");
  const goals = [];
  for (let id = 1; id <= hub.goals; id++) {
    const g = await getGoal(page, id);
    if (g) goals.push({ id, raisedUgnot: g.raisedUgnot, refundedUgnot: g.refundedUgnot });
  }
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
  names: Record<string, string>;
  check: { ok: boolean; problems: string[] };
  readAt: number;
};

async function readHistory(page: string): Promise<History> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 15, expire: 300 });
  const [{ txs, through }, totals] = await Promise.all([hubTransactions({ page, after: 0 }), chainTotals(page)]);
  const acts = toActivity(txs, config.hubPath, page);
  const times = await blockTimes(acts.map((a) => a.height));
  const activity = acts.map((a) => ({ ...a, time: times.get(a.height) ?? null }));
  const fans = [...new Set(activity.map((a) => a.fan))];
  const names = await namesOf(fans);
  const check = reconcile(activity, totals);
  if (through !== Number.MAX_SAFE_INTEGER) check.problems.push(`history read up to block ${through} only`);
  return { page, activity, names, check: { ok: check.ok && through === Number.MAX_SAFE_INTEGER, problems: check.problems }, readAt: Math.floor(Date.now() / 1000) };
}

export async function history(page: unknown): Promise<History> {
  if (typeof page !== "string" || !isAddress(page)) throw new ServiceError(400, "Send the page's g1 address.");
  return readHistory(page);
}
