import "server-only";

// The gno.land tx-indexer, through its documented queries (getTransactions,
// getBlocks, latestBlockHeight). Everything is paged and bounded. Values put
// into a query are checked addresses, numbers or the configured hub path, so
// nothing a user sends can change the query.

import type { IndexedTx } from "@/lib/activity";
import { config } from "@/lib/config";
import { isAddress } from "@/lib/gno";

import { ServiceError } from "./errors";

const TIMEOUT_MS = 20_000;
const PAGE = 200;
/** A page's whole history is read in at most this many pages. */
const MAX_PAGES = 50;
const BLOCKS_PER_QUERY = 60;

const TX_FIELDS = `
  hash index block_height
  messages { value { ... on MsgCall { func caller args } } }
  response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }`;

export async function gql<T>(query: string): Promise<T> {
  const res = await fetch(config.indexerUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "user-agent": "noren" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new ServiceError(502, "The gno.land indexer didn't answer. Try again in a moment.");
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length || !body.data) throw new ServiceError(502, "The gno.land indexer couldn't answer right now.");
  return body.data;
}

export async function latestHeight(): Promise<number> {
  const d = await gql<{ latestBlockHeight: number }>("{ latestBlockHeight }");
  return Number(d.latestBlockHeight) || 0;
}

type Row = IndexedTx & { index: number };

/**
 * Successful transactions with a hub event, oldest first, after a height and
 * up to an optional one, optionally only those whose event names one page.
 * through is the last height read completely: the caller's upTo (or the
 * chain's end), or less when maxPages ran out first.
 *
 * Paging uses only filter forms checked against the live indexer: height
 * ranges, and one block by index. (Its _or drops rows when combined with
 * other filters, and a negative number matches nothing.) A page ending inside
 * a block is followed by reading that block alone, so no block is ever split
 * or skipped, however many hub transactions it holds.
 */
export async function hubTransactions(opts: { page?: string; after: number; upTo?: number; maxPages?: number; hubPath?: string }): Promise<{ txs: IndexedTx[]; through: number }> {
  if (opts.page !== undefined && !isAddress(opts.page)) throw new ServiceError(400, "Not a page address.");
  const hub = opts.hubPath ?? config.hubPath;
  if (hub !== config.hubPath && !config.previousHubPaths.includes(hub)) throw new ServiceError(400, "Not a Noren hub.");
  const event = opts.page
    ? `GnoEvent: { pkg_path: { eq: "${hub}" }, attrs: { key: { eq: "page" }, value: { eq: "${opts.page}" } } }`
    : `GnoEvent: { pkg_path: { eq: "${hub}" } }`;
  const upTo = opts.upTo !== undefined ? Math.trunc(opts.upTo) : null;
  const end = upTo ?? Number.MAX_SAFE_INTEGER;
  const query = (range: string) =>
    gql<{ getTransactions: Row[] | null }>(`{
      getTransactions(
        where: { _and: [{ success: { eq: true } }, { response: { events: { ${event} } } }, ${range}] },
        order: { heightAndIndex: ASC }, limit: ${PAGE}
      ) { ${TX_FIELDS} }
    }`).then((d) => d.getTransactions ?? []);

  const out: IndexedTx[] = [];
  let h = Math.max(0, Math.trunc(opts.after));
  let pages = 0;
  const budget = opts.maxPages ?? MAX_PAGES;
  while (pages < budget) {
    pages++;
    const batch = await query(`{ block_height: { gt: ${h} } }${upTo !== null ? `, { block_height: { lt: ${upTo + 1} } }` : ""}`);
    if (batch.length < PAGE) return { txs: [...out, ...batch], through: end };
    // The page ended inside block L: keep the whole blocks before it, then
    // read L on its own, from its first transaction, by index.
    const L = batch[batch.length - 1].block_height;
    out.push(...batch.filter((t) => t.block_height < L));
    const block: Row[] = [];
    let more: Row[];
    do {
      if (pages >= budget) return { txs: out, through: L - 1 };
      pages++;
      const after = block.length ? `, { index: { gt: ${block[block.length - 1].index} } }` : "";
      more = await query(`{ block_height: { eq: ${L} } }${after}`);
      block.push(...more);
    } while (more.length === PAGE);
    out.push(...block);
    h = L;
  }
  return { txs: out, through: h };
}

/** Pages of the newest transactions read when a history is too long to read whole. */
const NEWEST_PAGES = 3;

/**
 * The newest successful transactions with a hub event naming page, above a
 * height, newest first in up to NEWEST_PAGES pages and returned oldest first,
 * in whole blocks only. from is the lowest height read completely (every
 * transaction from it up to the chain's end is included); from > after means
 * the blocks between after and from were not read.
 */
export async function newestHubTransactions(opts: { page: string; after: number; hubPath: string }): Promise<{ txs: IndexedTx[]; from: number }> {
  if (!isAddress(opts.page)) throw new ServiceError(400, "Not a page address.");
  const hub = opts.hubPath;
  if (hub !== config.hubPath && !config.previousHubPaths.includes(hub)) throw new ServiceError(400, "Not a Noren hub.");
  const event = `GnoEvent: { pkg_path: { eq: "${hub}" }, attrs: { key: { eq: "page" }, value: { eq: "${opts.page}" } } }`;
  const query = (range: string, order: "ASC" | "DESC") =>
    gql<{ getTransactions: Row[] | null }>(`{
      getTransactions(
        where: { _and: [{ success: { eq: true } }, { response: { events: { ${event} } } }, ${range}] },
        order: { heightAndIndex: ${order} }, limit: ${PAGE}
      ) { ${TX_FIELDS} }
    }`).then((d) => d.getTransactions ?? []);
  const after = Math.max(0, Math.trunc(opts.after));
  const out: Row[] = [];
  let below = Number.MAX_SAFE_INTEGER;
  for (let pages = 0; pages < NEWEST_PAGES; pages++) {
    const range = below === Number.MAX_SAFE_INTEGER ? `{ block_height: { gt: ${after} } }` : `{ block_height: { gt: ${after} } }, { block_height: { lt: ${below} } }`;
    const batch = await query(range, "DESC");
    if (batch.length < PAGE) {
      out.push(...batch);
      return { txs: out.reverse(), from: after + 1 };
    }
    // The page may have cut its oldest block: keep the whole blocks above it,
    // then read that block alone, by index, so no block is split.
    const L = batch[batch.length - 1].block_height;
    out.push(...batch.filter((t) => t.block_height > L));
    const block: Row[] = [];
    let more: Row[];
    do {
      const next = block.length ? `, { index: { gt: ${block[block.length - 1].index} } }` : "";
      more = await query(`{ block_height: { eq: ${L} } }${next}`, "ASC");
      block.push(...more);
    } while (more.length === PAGE);
    out.push(...block.reverse());
    below = L;
  }
  return { txs: out.reverse(), from: below };
}

/** Unix seconds for each height, asked in batches. */
export async function blockTimes(heights: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const unique = [...new Set(heights.map((x) => Math.trunc(x)))];
  for (let k = 0; k < unique.length; k += BLOCKS_PER_QUERY) {
    const batch = unique.slice(k, k + BLOCKS_PER_QUERY);
    const d = await gql<{ getBlocks: { height: number; time: string }[] }>(
      `{ getBlocks(where: { _or: [${batch.map((x) => `{ height: { eq: ${x} } }`).join(", ")}] }, limit: ${batch.length}) { height time } }`,
    );
    for (const r of d.getBlocks ?? []) {
      const t = Date.parse(r.time);
      if (Number.isFinite(t)) out.set(Number(r.height), Math.floor(t / 1000));
    }
  }
  return out;
}
