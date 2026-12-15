// The store on the hosted-database driver (@libsql/client, the client Turso
// uses), pointed at a local libSQL file so it runs offline. The rest of the
// server tests cover the node:sqlite driver; this proves the same SQL behaves
// the same way through libSQL, including the single-use RETURNING statements.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(join(tmpdir(), "noren-hosted-"));
let store: typeof import("./store");
let alerts: typeof import("./alerts-store");
let db: typeof import("./db");

beforeAll(async () => {
  process.env.TURSO_DATABASE_URL = `file:${join(dir, "hosted.db")}`;
  process.env.NOREN_UNLOCK_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 13 + 5) % 256)).toString("base64");
  db = await import("./db");
  store = await import("./store");
  alerts = await import("./alerts-store");
});

afterAll(async () => {
  await store.closeStore();
  delete process.env.TURSO_DATABASE_URL;
  // On Windows libSQL may hold the file until the process exits; the folder is in the OS temp directory either way.
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* left for the OS to clear */
  }
});

const PAGE = "g1hostedpage00000000000000000000000000000";

describe("store on the hosted driver", () => {
  it("uses the hosted driver when TURSO_DATABASE_URL is set", async () => {
    expect(db.hosted()).toBe(true);
    expect((await store.database()).file).toBeNull();
  });

  it("spends a challenge exactly once", async () => {
    const now = 1_000;
    await store.saveChallenge({ nonce: "n1", text: "t", purpose: "reveal", page: PAGE, link: "zine", exp: now + 300 }, now);
    const first = await store.spendChallenge("n1", now);
    expect(first).toMatchObject({ nonce: "n1", page: PAGE, link: "zine", exp: now + 300 });
    expect(await store.spendChallenge("n1", now)).toBeNull();
  });

  it("refuses an expired challenge", async () => {
    await store.saveChallenge({ nonce: "n2", text: "t", purpose: "reveal", page: PAGE, link: "zine", exp: 50 }, 10);
    expect(await store.spendChallenge("n2", 100)).toBeNull();
  });

  it("stores and finds a sealed link, keeping a bounded number of versions", async () => {
    const sealed = (n: number) => ({ iv: `iv${n}`, ciphertext: `c${n}`, tag: `t${n}` });
    for (let i = 1; i <= 5; i++) await store.saveLink(PAGE, "zine", `h${i}`, sealed(i), i, new Map([["zine", "h1"]]));
    expect(await store.findLink(PAGE, "zine", "h1")).toEqual(sealed(1)); // the one on chain is kept
    expect(await store.findLink(PAGE, "zine", "h5")).toEqual(sealed(5));
    expect(await store.findLink(PAGE, "zine", "h2")).toBeNull(); // older versions are dropped
  });

  it("hands out a Telegram code once", async () => {
    const code = await alerts.newTelegramCode(PAGE, 500);
    expect(await alerts.spendTelegramCode(code, 501)).toBe(PAGE);
    expect(await alerts.spendTelegramCode(code, 502)).toBeNull();
  });

  it("queues a delivery once and lets only one process claim it", async () => {
    expect(await alerts.enqueue("d1", PAGE, "discord", "hello", 700)).toBe(true);
    expect(await alerts.enqueue("d1", PAGE, "discord", "hello", 700)).toBe(false);
    const [d] = await alerts.due(700);
    expect(d).toMatchObject({ dedupe: "d1", page: PAGE, attempts: 0 });
    expect(await alerts.claim(d, 700, 120)).toBe(true);
    expect(await alerts.claim(d, 700, 120)).toBe(false);
    await alerts.delivered(d, 701);
    expect(await alerts.enqueue("d1", PAGE, "discord", "hello", 702)).toBe(false); // already sent
  });

  it("keeps the worker lease with one holder at a time", async () => {
    expect(await alerts.takeLease("a", 1_000, 60)).toBe(true);
    expect(await alerts.takeLease("b", 1_030, 60)).toBe(false);
    expect(await alerts.takeLease("b", 1_200, 60)).toBe(true);
  });

  it("saves alert settings with the webhook sealed", async () => {
    await alerts.saveSettings(PAGE, ["tip"], "https://discord.com/api/webhooks/1/secret-part", 800);
    expect((await alerts.getSettings(PAGE))?.discord).toBe("https://discord.com/api/webhooks/1/secret-part");
    const raw = await (await store.database()).get("SELECT * FROM alert_settings WHERE page = ?", [PAGE]);
    expect(JSON.stringify(raw)).not.toContain("secret-part");
  });
});
