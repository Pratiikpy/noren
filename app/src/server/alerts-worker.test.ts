// The alert worker, end to end over its real store and code: recorded onyx
// hub transactions come from a stand-in indexer, and Discord and Telegram
// are captured at the network boundary.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { HubPage } from "@/lib/views";

import recorded from "./__fixtures__/indexer-alerts.json";

const PAGE = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const WEBHOOK = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyzABCDEFGHIJ";

let hubHeight = 1_736_700;
const goalDeadline = 1_736_640 + 14 * 19_636;
const hubPage = async (page: string) =>
    page === PAGE
      ? ({
          owner: PAGE, unit: "matcha", height: hubHeight, supporters: 1,
          goal: { id: 1, title: "New brushes for the zine", targetUgnot: 3_000_000, raisedUgnot: 300_000, refundedUgnot: 0, deadline: goalDeadline, status: "open" },
        } as unknown as HubPage)
      : null;
vi.mock("@/lib/chain", () => ({
  nameOf: async (a: string) => (a === PAGE ? "nym-norenfan001" : ""),
  getHubPage: hubPage,
  getHubPageAt: async (_hub: string, page: string) => hubPage(page),
}));

const dir = mkdtempSync(join(tmpdir(), "noren-alerts-"));
let head = 1_736_600;
let discordStatus = 204;
const discord: { url: string; body: { content: string; allowed_mentions: unknown } }[] = [];
let worker: typeof import("./alerts-worker");
let store: typeof import("./alerts-store");

beforeAll(async () => {
  process.env.NOREN_DATA_DIR = dir;
  // The fixture records real transactions to hub v2, so the worker reads them as v2's.
  process.env.NEXT_PUBLIC_HUB_PATH = "gno.land/r/nym-noren001/hub/v2";
  // One hub in these tests; reading several hubs is covered by its own test below.
  process.env.NEXT_PUBLIC_PREVIOUS_HUB_PATHS = "";
  process.env.NOREN_UNLOCK_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 53 + 7) % 256)).toString("base64");
  process.env.NEXT_PUBLIC_BLOCK_SECONDS = "4.4";
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (url.startsWith("https://discord.com/")) {
      discord.push({ url, body: JSON.parse(init.body) });
      return new Response(discordStatus === 204 ? null : "{}", { status: discordStatus });
    }
    const q = JSON.parse(init.body).query as string;
    if (q.includes("latestBlockHeight")) return Response.json({ data: { latestBlockHeight: head } });
    const gt = Number(/block_height: \{ gt: (\d+)/.exec(q)?.[1] ?? 0);
    const lt = Number(/lt: (\d+)/.exec(q)?.[1] ?? Infinity);
    return Response.json({ data: { getTransactions: (recorded as { block_height: number }[]).filter((t) => t.block_height > gt && t.block_height < lt) } });
  });
  worker = await import("./alerts-worker");
  store = await import("./alerts-store");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await (await import("./store")).closeStore();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  discord.length = 0;
});

describe("alert worker", () => {
  it("starts at the indexer's head and sends nothing from before", async () => {
    await store.saveSettings(PAGE, ["tip", "pledge", "unlock", "ema", "reminder"], WEBHOOK, 1);
    await worker.tick();
    expect(await store.getState("cursor")).toBe("1736600");
    expect(discord).toHaveLength(0);
  });

  it("sends each new tip and pledge once, with the fan's words and goal progress, mentions off", async () => {
    head = 1_736_700;
    await worker.tick();
    const texts = discord.map((d) => d.body.content);
    expect(texts).toHaveLength(2);
    expect(texts[0]).toContain("🍵 g15j72qd…04pa sent you 0.4 GNOT on Noren");
    expect(texts[0]).toContain("Loved the last zine issue!");
    expect(texts[0]).toContain("onyx.testnets.gno.land/u/nym-norenfan001");
    expect(texts[1]).toContain("🎯 g15j72qd…04pa pledged 0.3 GNOT to “New brushes for the zine”");
    expect(texts[1]).toContain("Now at 10% of 3 GNOT.");
    expect(discord.every((d) => JSON.stringify(d.body.allowed_mentions) === '{"parse":[]}')).toBe(true);
    expect(await store.getState("cursor")).toBe("1736700");
  });

  it("never sends the same event twice, even when blocks are read again", async () => {
    await store.setState("cursor", "1736600");
    await worker.tick();
    expect(discord).toHaveLength(0);
  });

  it("honours the owner's switches", async () => {
    await store.saveSettings(PAGE, ["pledge"], undefined, 2);
    await store.setState("cursor", "1736600");
    await (await (await import("./store")).database()).exec("DELETE FROM alert_sent");
    await worker.tick();
    expect(discord.map((d) => d.body.content.slice(0, 2))).toEqual(["🎯"]);
  });

  it("queues the 48-hour goal reminder once", async () => {
    await store.saveSettings(PAGE, ["reminder"], undefined, 3);
    hubHeight = goalDeadline - Math.round((40 * 3600) / 4.4); // about 40 hours left
    const db = (await (await import("./store")).database());
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 10 * 60_000 });
    await worker.tick();
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await worker.tick();
    vi.useRealTimers();
    const reminders = discord.filter((d) => d.body.content.startsWith("⏳"));
    expect(reminders).toHaveLength(1);
    expect(reminders[0].body.content).toContain("About 40 hours left on “New brushes for the zine”: 10% of 3 GNOT");
    expect(await db.get("SELECT COUNT(*) AS n FROM alert_outbox")).toEqual({ n: 0 });
  });

  it("retries when Discord is busy and switches the channel off when the webhook is gone", async () => {
    await store.saveSettings(PAGE, ["tip"], undefined, 4);
    const db = (await (await import("./store")).database());
    await db.exec("DELETE FROM alert_sent");
    await store.setState("cursor", "1736600");
    discordStatus = 500;
    await worker.tick();
    const queued = await db.all("SELECT attempts FROM alert_outbox") as { attempts: number }[];
    expect(queued).toEqual([{ attempts: 1 }]);

    discordStatus = 404;
    await db.exec("UPDATE alert_outbox SET next_at = 0");
    await worker.tick();
    const s = (await store.getSettings(PAGE))!;
    expect(s.discord).toBeNull();
    expect(s.problem).toContain("webhook no longer exists");
    expect(await db.get("SELECT COUNT(*) AS n FROM alert_outbox")).toEqual({ n: 0 });
  });

  it("lets only one process claim a delivery, and tells the owner when one is given up", async () => {
    const db = (await (await import("./store")).database());
    await store.saveSettings(PAGE, ["tip"], WEBHOOK, 6);
    await store.enqueue("claim-test", PAGE, "discord", "hello", 100);
    const [d] = await store.due(100);
    expect(await store.claim(d, 100, 120)).toBe(true);
    expect(await store.claim(d, 100, 120)).toBe(false);
    await db.run("UPDATE alert_outbox SET attempts = ? WHERE id = ?", [store.MAX_ATTEMPTS - 1, d.id]);
    expect(await store.retryLater({ ...d, attempts: store.MAX_ATTEMPTS - 1 }, 100)).toBe(false);
    expect(await db.get("SELECT COUNT(*) AS n FROM alert_outbox WHERE dedupe = 'claim-test'")).toEqual({ n: 0 });
  });

  it("sends at most PER_PAGE of one page's deliveries per pass", async () => {
    const db = (await (await import("./store")).database());
    await db.exec("DELETE FROM alert_outbox");
    for (let i = 0; i < 12; i++) await store.enqueue(`busy-${i}`, PAGE, "discord", `m${i}`, 200);
    await store.enqueue("quiet-1", "g1quietpage", "discord", "q", 200);
    const batch = await store.due(200);
    expect(batch.filter((d) => d.page === PAGE)).toHaveLength(store.PER_PAGE);
    expect(batch.some((d) => d.page === "g1quietpage")).toBe(true);
    await db.exec("DELETE FROM alert_outbox");
  });

  it("keeps the webhook sealed at rest", async () => {
    await store.saveSettings(PAGE, ["tip"], WEBHOOK, 5);
    const raw = await (await (await import("./store")).database()).get("SELECT * FROM alert_settings") as Record<string, unknown>;
    expect(JSON.stringify(raw)).not.toContain("abcdefghijklmnop");
    expect((await store.getSettings(PAGE))?.discord).toBe(WEBHOOK);
  });

  it("lets only one process hold the lease", async () => {
    const now = Math.floor(Date.now() / 1000) + 3_600; // after the worker's own lease from the ticks above
    expect(await store.takeLease("a", now, 60)).toBe(true);
    expect(await store.takeLease("b", now + 30, 60)).toBe(false);
    expect(await store.takeLease("a", now + 30, 60)).toBe(true);
    expect(await store.takeLease("b", now + 200, 60)).toBe(true);
  });
});
