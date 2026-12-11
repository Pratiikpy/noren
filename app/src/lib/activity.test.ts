import { describe, expect, it } from "vitest";

import fixture from "./__fixtures__/indexer-fantest.json";
import { reconcile, sources, supporters, supportersCsv, toActivity, type Activity, type IndexedTx } from "./activity";

// The fixture is a recording of real transactions to hub v2, so it keeps v2's path.
const HUB = "gno.land/r/nym-noren001/hub/v2";
const PAGE = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const FAN = "g15j72qdshjt6t5phvzftvyh9x6yt8jr35qs04pa";

const act = (over: Partial<Activity>): Activity => ({ kind: "tip", fan: FAN, ugnot: 0, height: 1, time: 1_000, hash: "h", event: 0, message: "", ...over });

describe("page activity from the indexer (live onyx capture)", () => {
  const acts = toActivity(fixture as IndexedTx[], HUB, PAGE);

  it("keeps only this page's fan and money events, oldest first, with the fan's words", () => {
    expect(acts.map((a) => a.kind)).toEqual(["unlock", "react", "ema", "ema"]);
    expect(acts[0]).toMatchObject({ fan: FAN, ugnot: 500_000, link: "brush-pack-v2-2em0" });
    expect(acts[1].reaction).toBe("sakura");
    expect(acts[2].message).toBe("Your zine made my week 暖簾");
    expect(acts.every((a, i) => i === 0 || a.height >= acts[i - 1].height)).toBe(true);
    expect(acts[0].hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("ignores events for other pages and other realms", () => {
    expect(toActivity(fixture as IndexedTx[], HUB, "g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d")).toEqual([]);
    expect(toActivity(fixture as IndexedTx[], "gno.land/r/other/hub", PAGE)).toEqual([]);
  });

  it("agrees with the chain's totals for this page", () => {
    expect(reconcile(acts, { tippedUgnot: 500_000, supporters: 1, goals: [] })).toEqual({ ok: true, problems: [] });
    expect(reconcile(acts, { tippedUgnot: 700_000, supporters: 1, goals: [] }).ok).toBe(false);
  });
});

describe("sums, supporters and CSV", () => {
  const acts = [
    act({ kind: "tip", ugnot: 1_000_000, time: 100 }),
    act({ kind: "pledge", ugnot: 2_000_000, time: 200, goal: 1 }),
    act({ kind: "unlock", ugnot: 500_000, time: 300, fan: "g1other" }),
    act({ kind: "refund", ugnot: 2_000_000, time: 400, goal: 1 }),
    act({ kind: "ema", time: 500 }),
  ];

  it("splits income by source and window", () => {
    // The refunded pledge is not income: the goal keeps 0 of the 2 GNOT pledged.
    expect(sources(acts, null)).toEqual({ tips: 1_000_000, goal: 0, paid: 500_000, refunded: 2_000_000, counts: { tips: 1, goal: 1, paid: 1 } });
    // A window that holds the refund but not its pledge shows neither.
    expect(sources(acts, 250)).toEqual({ tips: 0, goal: 0, paid: 500_000, refunded: 0, counts: { tips: 0, goal: 0, paid: 1 } });
  });

  it("counts a supporter once, by their first payment", () => {
    const s = supporters(acts);
    expect(s).toHaveLength(2);
    // 1 GNOT tipped and 2 GNOT pledged then refunded: 1 GNOT stayed.
    expect(s[0]).toMatchObject({ fan: FAN, totalUgnot: 1_000_000, payments: 2, kinds: ["tip", "pledge"], firstTime: 100 });
  });

  it("checks pledges and refunds per goal", () => {
    const r = reconcile(acts, { tippedUgnot: 1_500_000, supporters: 2, goals: [{ id: 1, raisedUgnot: 2_000_000, refundedUgnot: 1_000_000 }] });
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual(["goal 1 refunds: indexer 2000000, chain 1000000"]);
  });

  it("writes CSV that a spreadsheet can't turn into a formula", () => {
    const csv = supportersCsv(supporters(acts), { [FAN]: "=HYPERLINK(\"x\")" });
    const [head, first] = csv.trim().split("\n");
    expect(head).toContain('"address","gno.land name"');
    expect(first).toContain(`"'=HYPERLINK(""x"")"`);
    expect(first).toContain('"1"');
  });
});

describe("the words of each event", () => {
  const call = (func: string, args: string[]) => ({ type: "/vm.m_call", value: { caller: FAN, func, args, pkg_path: HUB } });
  const tx = (msg: ReturnType<typeof call>, type: string, attrs: Record<string, string>, h = 10) => ({
    hash: "a".repeat(64), block_height: h, messages: [msg],
    response: { events: [{ type, pkg_path: HUB, attrs: Object.entries(attrs).map(([key, value]) => ({ key, value })) }] },
  });
  it("takes a pledge's message from its last argument on hub v5 and later, and on earlier hubs", () => {
    const v5 = toActivity([tx(call("Pledge", [PAGE, "2", "for the zine"]), "Pledge", { page: PAGE, fan: FAN, goal: "2", ugnot: "1000000" })] as unknown as IndexedTx[], HUB, PAGE);
    expect(v5[0].message).toBe("for the zine");
    const v4 = toActivity([tx(call("Pledge", [PAGE, "go!"]), "Pledge", { page: PAGE, fan: FAN, goal: "1", ugnot: "1000000" })] as unknown as IndexedTx[], HUB, PAGE);
    expect(v4[0].message).toBe("go!");
  });
  it("keeps a goal's title from the owner's SetGoal call", () => {
    const set = toActivity([tx(call("SetGoal", ["New tablet", "50000000", "1000"]), "GoalSet", { page: PAGE, goal: "3" })] as unknown as IndexedTx[], HUB, PAGE);
    expect(set[0]).toMatchObject({ kind: "goal", goal: 3, message: "New tablet" });
  });
});

describe("who counts as a supporter, by hub version", () => {
  it("drops a fan whose pledges on hub v5 or later were all taken back, but keeps one from an earlier hub", () => {
    const acts = [
      act({ fan: "g1a", kind: "pledge", ugnot: 1_000_000, hub: 5, goal: 1 }),
      act({ fan: "g1a", kind: "refund", ugnot: 1_000_000, hub: 5, goal: 1, height: 2 }),
      act({ fan: "g1b", kind: "pledge", ugnot: 1_000_000, hub: 4, goal: 1 }),
      act({ fan: "g1b", kind: "refund", ugnot: 1_000_000, hub: 4, goal: 1, height: 2 }),
      act({ fan: "g1c", kind: "pledge", ugnot: 1_000_000, hub: 6, goal: 1 }),
      act({ fan: "g1c", kind: "refund", ugnot: 1_000_000, hub: 6, goal: 1, height: 2 }),
      act({ fan: "g1c", kind: "tip", ugnot: 100_000, hub: 6, height: 3 }),
    ];
    expect(supporters(acts).map((s) => s.fan).sort()).toEqual(["g1b", "g1c"]);
  });
  it("skips the supporter count check from hub v6, where counts carry across hubs", () => {
    const acts = [act({ kind: "tip", ugnot: 1_000_000, hub: 6 })];
    expect(reconcile(acts, { tippedUgnot: 1_000_000, supporters: 4, goals: [] }, 6).ok).toBe(true);
    expect(reconcile(acts, { tippedUgnot: 1_000_000, supporters: 4, goals: [] }, 5).ok).toBe(false);
  });
});
