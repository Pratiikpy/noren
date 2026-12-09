import "server-only";

// A page's history for Studio: every hub event whose "page" is the owner,
// from the tx-indexer (filtered by event attribute, so only this page's
// transactions come back), with each block's time, and checked against the
// hub's totals on chain. Cached for 15 seconds per page.

import { cacheLife } from "next/cache";

import { reconcile, toActivity, type Activity, type ChainTotals, type IndexedTx } from "@/lib/activity";
import { getGoal, getHubPage, nameOf } from "@/lib/chain";
import { config } from "@/lib/config";
import { isAddress } from "@/lib/gno";

import { ServiceError } from "./errors";

const INDEXER_TIMEOUT_MS = 20_000;
/** Block heights asked for in one indexer request (one alias each). */
const BLOCKS_PER_QUERY = 60;

async function gql<T>(query: string): Promise<T> {
  const res = await fetch(config.indexerUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "noren-studio" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(INDEXER_TIMEOUT_MS),
  });
  if (!res.ok) throw new ServiceError(502, "The gno.land indexer didn't answer. Try again in a moment.");
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length || !body.data) throw new ServiceError(502, "The gno.land indexer couldn't read this page's history right now.");
  return body.data;
}

async function pageTransactions(page: string): Promise<IndexedTx[]> {
  // page is a checked g1 address and hubPath comes from config: neither can
  // break out of the GraphQL string.
  const data = await gql<{ transactions: IndexedTx[] }>(`{
    transactions(filter: { success: true, events: [{ gno_event: { pkg_path: "${config.hubPath}", attrs: [{ key: "page", value: "${page}" }] } }] }) {
      hash block_height
      messages { value { ... on MsgCall { func caller args } } }
      response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
    }
  }`);
  return data.transactions ?? [];
}

/** Unix seconds for each height, asked in batches with one alias per height. */
async function blockTimes(heights: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const unique = [...new Set(heights)];
  for (let i = 0; i < unique.length; i += BLOCKS_PER_QUERY) {
    const batch = unique.slice(i, i + BLOCKS_PER_QUERY);
    const q = batch.map((h) => `b${h}: blocks(filter: { from_height: ${h}, to_height: ${h} }) { height time }`).join("\n");
    const data = await gql<Record<string, { height: number; time: string }[]>>(`{ ${q} }`);
    for (const rows of Object.values(data)) {
      for (const r of rows ?? []) {
        const t = Date.parse(r.time);
        if (Number.isFinite(t)) out.set(r.height, Math.floor(t / 1000));
      }
    }
  }
  return out;
}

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
  const [txs, totals] = await Promise.all([pageTransactions(page), chainTotals(page)]);
  const acts = toActivity(txs, config.hubPath, page);
  const times = await blockTimes(acts.map((a) => a.height));
  const activity = acts.map((a) => ({ ...a, time: times.get(a.height) ?? null }));
  const fans = [...new Set(activity.map((a) => a.fan))];
  const names = Object.fromEntries(await Promise.all(fans.map(async (f) => [f, await nameOf(f).catch(() => "")] as const)));
  return { page, activity, names, check: reconcile(activity, totals), readAt: Math.floor(Date.now() / 1000) };
}

export async function history(page: unknown): Promise<History> {
  if (typeof page !== "string" || !isAddress(page)) throw new ServiceError(400, "Send the page's g1 address.");
  return readHistory(page);
}
