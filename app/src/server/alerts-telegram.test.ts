// Telegram linking end to end over the real store and worker: the owner's
// one-time /start code, single use and expiry, private chats only, /stop, the
// update offset, and delivery to the linked chat. Telegram's Bot API is
// captured at the network boundary.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const PAGE = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const CHAT = 4242;

vi.mock("@/lib/chain", () => ({
  nameOf: async (a: string) => (a === PAGE ? "nym-norenfan001" : ""),
  getHubPage: async () => null,
}));

type Update = { update_id: number; message: { chat: { id: number; type: string }; text: string } };
const dir = mkdtempSync(join(tmpdir(), "noren-tg-"));
let updates: Update[] = [];
let offsets: number[] = [];
const sent: { chat_id: number | string; text: string }[] = [];
let sendStatus: { ok: boolean; error_code?: number; description?: string } = { ok: true };
let worker: typeof import("./alerts-worker");
let store: typeof import("./alerts-store");
let senders: typeof import("./alert-senders");

const msg = (id: number, text: string, type = "private", chat = CHAT): Update => ({ update_id: id, message: { chat: { id: chat, type }, text } });

beforeAll(async () => {
  process.env.NOREN_DATA_DIR = dir;
  process.env.NOREN_TELEGRAM_BOT_TOKEN = "123456:TEST-token_for-noren-alerts-0123456789";
  process.env.NOREN_UNLOCK_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 31 + 5) % 256)).toString("base64");
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    if (url.startsWith("https://api.telegram.org/")) {
      const method = url.split("/").pop();
      const body = JSON.parse(init.body);
      if (method === "getUpdates") {
        offsets.push(body.offset);
        return Response.json({ ok: true, result: updates.filter((u) => u.update_id >= body.offset) });
      }
      if (method === "sendMessage") {
        sent.push({ chat_id: body.chat_id, text: body.text });
        return Response.json(sendStatus);
      }
      if (method === "getMe") return Response.json({ ok: true, result: { username: "noren_test_bot" } });
    }
    // The indexer: no new blocks.
    const q = JSON.parse(init.body).query as string;
    if (q.includes("latestBlockHeight")) return Response.json({ data: { latestBlockHeight: 100 } });
    return Response.json({ data: { getTransactions: [] } });
  });
  worker = await import("./alerts-worker");
  store = await import("./alerts-store");
  senders = await import("./alert-senders");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await (await import("./store")).closeStore();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  sent.length = 0;
  offsets = [];
  sendStatus = { ok: true };
});

/** One worker pass, as a later tick (the lease is per holder and refreshes). */
async function tick() {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 60_000 });
  await worker.tick();
  vi.useRealTimers();
}

describe("Telegram linking", () => {
  it("links the chat that sends a fresh /start code, and says so", async () => {
    await store.saveSettings(PAGE, ["tip"], undefined, Math.floor(Date.now() / 1000));
    const code = await store.newTelegramCode(PAGE, Math.floor(Date.now() / 1000));
    updates = [msg(1, `/start ${code}`)];
    await tick();
    expect((await store.getSettings(PAGE))?.telegramChat).toBe(String(CHAT));
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/Noren alerts are on for .*nym-norenfan001.*Send \/stop/);
  });

  it("moves past handled updates, so a /start is never handled twice", async () => {
    await tick();
    expect(offsets.at(-1)).toBe(2);
    expect(sent).toHaveLength(0);
  });

  it("refuses a code a second time, and an expired one", async () => {
    const now = Math.floor(Date.now() / 1000);
    const used = await store.newTelegramCode(PAGE, now);
    expect(await store.spendTelegramCode(used, now)).toBe(PAGE);
    const stale = await store.newTelegramCode(PAGE, now - store.TG_CODE_SECONDS - 5);
    updates = [msg(2, `/start ${used}`, "private", 7), msg(3, `/start ${stale}`, "private", 8)];
    await tick();
    expect(sent.map((s) => s.text)).toEqual([
      "That link has expired. Open Studio and press Connect Telegram again.",
      "That link has expired. Open Studio and press Connect Telegram again.",
    ]);
    expect((await store.getSettings(PAGE))?.telegramChat).toBe(String(CHAT));
  });

  it("ignores groups and channels, so a code shared in a group links nothing", async () => {
    const code = await store.newTelegramCode(PAGE, Math.floor(Date.now() / 1000));
    updates = [msg(4, `/start ${code}`, "group", -100)];
    await tick();
    expect(sent).toHaveLength(0);
    expect((await store.getSettings(PAGE))?.telegramChat).toBe(String(CHAT));
  });

  it("answers a bare /start with how to connect", async () => {
    updates = [msg(5, "/start", "private", 9)];
    await tick();
    expect(sent[0].text).toBe("Open Studio on Noren and press Connect Telegram to get alerts for your page.");
  });

  it("delivers to the linked chat, and switches Telegram off when the bot is blocked", async () => {
    expect(await senders.sendTelegram(String(CHAT), "🍵 a tip")).toEqual({ kind: "sent" });
    expect(sent.at(-1)).toEqual({ chat_id: String(CHAT), text: "🍵 a tip" });
    sendStatus = { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" };
    const r = await senders.sendTelegram(String(CHAT), "🍵 another");
    expect(r.kind).toBe("gone");
  });

  it("unlinks on /stop", async () => {
    updates = [msg(6, "/stop")];
    await tick();
    expect((await store.getSettings(PAGE))?.telegramChat).toBeNull();
    expect(sent.at(-1)?.text).toBe("Noren alerts are off. Connect again from Studio any time.");
    updates = [msg(7, "/stop")];
    await tick();
    expect(sent.at(-1)?.text).toBe("No Noren alerts were on for this chat.");
  });
});
