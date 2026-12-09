import { afterEach, describe, expect, it, vi } from "vitest";

import { hubTransactions } from "./indexer";

type Tx = { hash: string; index: number; block_height: number; messages: never[]; response: { events: never[] } };

/** n transactions in each block, from height 1001. */
function chain(blocks: number[]): Tx[] {
  const out: Tx[] = [];
  blocks.forEach((n, b) => {
    for (let i = 0; i < n; i++) out.push({ hash: `h${1001 + b}-${i}`, index: i, block_height: 1001 + b, messages: [], response: { events: [] } });
  });
  return out;
}

/** Serves the filter forms the reader uses, the way the live indexer answers (null for no rows). */
function serve(all: Tx[]) {
  const queries: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
    const q = JSON.parse(init.body).query as string;
    queries.push(q);
    expect(q).not.toContain("_or"); // the live indexer drops rows with _or
    const gt = /block_height: \{ gt: (\d+) \}/.exec(q);
    const lt = /block_height: \{ lt: (\d+) \}/.exec(q);
    const eq = /block_height: \{ eq: (\d+) \}/.exec(q);
    const ix = /index: \{ gt: (\d+) \}/.exec(q);
    const limit = Number(/limit: (\d+)/.exec(q)?.[1]);
    const rows = all
      .filter((t) => (!gt || t.block_height > Number(gt[1])) && (!lt || t.block_height < Number(lt[1])) && (!eq || t.block_height === Number(eq[1])) && (!ix || t.index > Number(ix[1])))
      .slice(0, limit);
    return new Response(JSON.stringify({ data: { getTransactions: rows.length ? rows : null } }));
  });
  return queries;
}

afterEach(() => vi.unstubAllGlobals());

describe("hubTransactions paging", () => {
  it("reads every transaction once, in order, across pages", async () => {
    const all = chain(Array(150).fill(3));
    serve(all);
    const { txs, through } = await hubTransactions({ after: 0 });
    expect(txs.map((t) => t.hash)).toEqual(all.map((t) => t.hash));
    expect(through).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("reads a block with more hub transactions than a page holds, whole", async () => {
    const all = chain([5, 450, 2]);
    serve(all);
    const { txs } = await hubTransactions({ after: 0 });
    expect(txs.map((t) => t.hash)).toEqual(all.map((t) => t.hash));
  });

  it("respects an upper height and reports it as read through", async () => {
    serve(chain(Array(20).fill(3)));
    const { txs, through } = await hubTransactions({ after: 1010, upTo: 1012 });
    expect(new Set(txs.map((t) => t.block_height))).toEqual(new Set([1011, 1012]));
    expect(txs).toHaveLength(6);
    expect(through).toBe(1012);
  });

  it("says how far it read when it runs out of pages, never past a block it didn't finish", async () => {
    serve(chain(Array(300).fill(3)));
    const { txs, through } = await hubTransactions({ after: 0, maxPages: 2 });
    expect(Math.max(...txs.map((t) => t.block_height))).toBeLessThanOrEqual(through + 1);
    expect(txs.filter((t) => t.block_height <= through)).toHaveLength((through - 1000) * 3);
    expect(through).toBeLessThan(1300);
  });

  it("refuses a page that is not an address before asking the indexer", async () => {
    const queries = serve([]);
    await expect(hubTransactions({ page: '") { x } #', after: 0 })).rejects.toThrow("Not a page address.");
    expect(queries).toHaveLength(0);
  });
});
