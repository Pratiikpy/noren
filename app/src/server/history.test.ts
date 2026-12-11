// Studio's history for a page that moved hubs (ADR-28): both hubs are read,
// each is checked against its own totals, and the result is one history in
// block order with each supporter counted once. The indexer and chain reads
// are replaced by two small fake hubs; the merging and checking are real.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { IndexedTx } from "@/lib/activity";

const PAGE = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const A = "g15j72qdshjt6t5phvzftvyh9x6yt8jr35qs04pa";
const B = "g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av";
const V3 = "gno.land/r/nym-noren001/hub/v3";
const V2 = "gno.land/r/nym-noren001/hub/v2";

/** One successful Tip from fan to PAGE on hub, as the indexer returns it. */
function tip(hub: string, fan: string, ugnot: number, height: number): IndexedTx {
  return {
    hash: `${hub}-${height}`, block_height: height, index: 0, success: true,
    messages: [{ value: { __typename: "MsgCall", caller: fan, func: "Tip", pkg_path: hub, send: `${ugnot}ugnot`, args: [PAGE, ""] } }],
    response: { events: [{ __typename: "GnoEvent", type: "Tip", pkg_path: hub, attrs: [{ key: "page", value: PAGE }, { key: "fan", value: fan }, { key: "ugnot", value: String(ugnot) }] }] },
  } as unknown as IndexedTx;
}

const txs: Record<string, IndexedTx[]> = {};
const totals: Record<string, { tipped: number; supporters: number } | null> = {};

vi.mock("next/cache", () => ({ cacheLife: () => undefined }));
vi.mock("./indexer", () => ({
  hubTransactions: async (o: { hubPath: string }) => ({ txs: txs[o.hubPath] ?? [], through: Number.MAX_SAFE_INTEGER }),
  blockTimes: async (hs: number[]) => new Map(hs.map((h) => [h, 1_800_000_000 + h])),
}));
vi.mock("@/lib/chain", () => ({
  getHubPageAt: async (hub: string) => (totals[hub] ? { tippedUgnot: totals[hub]!.tipped, supporters: totals[hub]!.supporters, goals: 0 } : null),
  getGoal: async () => null,
  nameOf: async () => "",
}));

beforeEach(() => {
  vi.resetModules();
  process.env.NEXT_PUBLIC_HUB_PATH = V3;
  // A deployment where v3 is current and v2 came before it.
  process.env.NEXT_PUBLIC_PREVIOUS_HUB_PATHS = V2;
});

describe("history across hub versions", () => {
  it("merges both hubs in block order, counts each supporter once, and checks each hub", async () => {
    txs[V2] = [tip(V2, A, 1_000_000, 100)];
    txs[V3] = [tip(V3, B, 500_000, 300), tip(V3, A, 200_000, 200)];
    totals[V2] = { tipped: 1_000_000, supporters: 1 };
    totals[V3] = { tipped: 700_000, supporters: 2 };
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.hubs).toEqual([V3, V2]);
    expect(h.activity.map((a) => a.height)).toEqual([100, 200, 300]);
    expect(h.supporters).toBe(2);
    expect(h.check).toEqual({ ok: true, problems: [] });
  });

  it("names the hub whose records disagree with its totals", async () => {
    txs[V2] = [tip(V2, A, 1_000_000, 100)];
    txs[V3] = [tip(V3, B, 500_000, 300)];
    totals[V2] = { tipped: 2_000_000, supporters: 1 };
    totals[V3] = { tipped: 500_000, supporters: 1 };
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.check.ok).toBe(false);
    expect(h.check.problems).toEqual(["v2: tips and unlocks: indexer 1000000, chain 2000000"]);
  });

  it("reads only the current hub for a page that never lived elsewhere", async () => {
    txs[V3] = [tip(V3, B, 500_000, 300)];
    totals[V2] = null;
    totals[V3] = { tipped: 500_000, supporters: 1 };
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.hubs).toEqual([V3]);
    expect(h.check.ok).toBe(true);
  });

  it("shows the history of a page still on an earlier hub", async () => {
    totals[V3] = null;
    totals[V2] = { tipped: 0, supporters: 0 };
    txs[V2] = [];
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.hubs).toEqual([V2]);
  });

  it("refuses a wallet with no page on any hub", async () => {
    totals[V3] = null;
    totals[V2] = null;
    const { history } = await import("./history");
    await expect(history(PAGE)).rejects.toMatchObject({ status: 404 });
  });
});

// From hub/v6 a page's count starts from what earlier hubs counted (ADR-40).
// Hubs before v6 each counted only their own supporters, so for a page that
// moved through several, the page can show fewer than the history finds
// (ADR-44): Studio counts the history and says what the page shows.
describe("supporters on hub v6", () => {
  const V6 = "gno.land/r/nym-noren001/hub/v6";
  const V5 = "gno.land/r/nym-noren001/hub/v5";
  const C = "g1srtfvnn0huukrnkpdsmpkp6mwesj6upds4c7tz";

  beforeEach(() => {
    process.env.NEXT_PUBLIC_HUB_PATH = V6;
    process.env.NEXT_PUBLIC_PREVIOUS_HUB_PATHS = `${V5},${V3}`;
    totals[V2] = null;
  });

  it("counts everyone the history finds when the page started from a smaller count", async () => {
    txs[V3] = [tip(V3, A, 1_000_000, 100), tip(V3, B, 1_000_000, 110)];
    txs[V5] = [tip(V5, C, 1_000_000, 200)];
    txs[V6] = [];
    totals[V3] = { tipped: 2_000_000, supporters: 2 };
    totals[V5] = { tipped: 1_000_000, supporters: 1 };
    totals[V6] = { tipped: 0, supporters: 2 }; // carried the larger earlier count
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.supporters).toBe(3);
    expect(h.onPage).toBe(2);
    expect(h.check).toEqual({ ok: true, problems: [] });
  });

  it("flags a page that counts more supporters than the history holds", async () => {
    txs[V3] = [tip(V3, A, 1_000_000, 100)];
    txs[V5] = [];
    txs[V6] = [];
    totals[V3] = { tipped: 1_000_000, supporters: 1 };
    totals[V5] = { tipped: 0, supporters: 0 };
    totals[V6] = { tipped: 0, supporters: 2 };
    const { history } = await import("./history");
    const h = await history(PAGE);
    expect(h.check.ok).toBe(false);
    expect(h.check.problems).toContain("supporters: the page counts 2, the history finds 1");
    expect(h.supporters).toBe(2);
  });
});
