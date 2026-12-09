import "server-only";

// The alert worker (F17). One process holds a lease and, every few seconds:
//   1. reads new hub events from the indexer, from its saved cursor up to the
//      indexer's head (bounded), and queues one delivery per event and channel
//      for each page that asked for that kind of alert;
//   2. queues goal reminders 48 h and 8 h before a deadline;
//   3. sends what is due from the outbox, retrying with backoff and switching
//      a channel off when Discord or Telegram says it is gone;
//   4. links Telegram chats that sent the bot a /start code, and unlinks /stop.
// Deliveries are keyed (transaction, event, channel), so reading a block twice
// never sends twice. On first start the cursor begins at the indexer's head:
// nothing from before alerts existed is sent.

import { randomUUID } from "node:crypto";

import { toActivity, type Activity } from "@/lib/activity";
import { getHubPage, nameOf } from "@/lib/chain";
import { config } from "@/lib/config";

import { alertFor, reminderFor, settingFor } from "./alerts-format";
import {
  claim,
  delivered,
  disableChannel,
  due,
  dropDelivery,
  enqueue,
  getSettings,
  getState,
  noteProblem,
  retryLater,
  setState,
  setTelegramChat,
  spendTelegramCode,
  subscribedPages,
  takeLease,
  unlinkTelegramChat,
  type AlertSettings,
  type Channel,
} from "./alerts-store";
import { sendDiscord, sendTelegram, telegram, telegramReady, type SendResult } from "./alert-senders";
import { hubTransactions, latestHeight } from "./indexer";

const TICK_MS = 8_000;
const LEASE_SECONDS = 60;
/** Blocks read per tick at most, so a long outage catches up in steps. */
const MAX_BLOCKS_PER_TICK = 3_000;
const REMINDER_EVERY_MS = 5 * 60_000;
/** How long a claimed delivery is reserved before another process may try it. */
const CLAIM_SECONDS = 120;

const now = () => Math.floor(Date.now() / 1000);
const holder = randomUUID();

function short(addr: string): string {
  return `${addr.slice(0, 8)}…${addr.slice(-4)}`;
}

async function who(addr: string): Promise<string> {
  const n = await nameOf(addr).catch(() => "");
  return n ? `@${n}` : short(addr);
}

async function pageUrl(page: string): Promise<string> {
  const n = await nameOf(page).catch(() => "");
  return `${config.gnowebUrl.replace(/^https?:\/\//, "")}/u/${n || page}`;
}

function channelsOf(s: AlertSettings): Channel[] {
  return [...(s.discord ? (["discord"] as const) : []), ...(s.telegramChat ? (["telegram"] as const) : [])];
}

/**
 * Queues alerts for the events in [after+1, upTo] and returns the last height
 * read completely, which is where the cursor may move to.
 */
async function queueEvents(after: number, upTo: number): Promise<number> {
  const subs = new Map(subscribedPages().map((s) => [s.page, s]));
  if (subs.size === 0) return upTo;
  const { txs, through } = await hubTransactions({ after, upTo });
  for (const [page, s] of subs) {
    const acts = toActivity(txs, config.hubPath, page);
    if (!acts.length) continue;
    const hub = await getHubPage(page).catch(() => null);
    const url = await pageUrl(page);
    for (const a of acts) {
      const setting = settingFor(a.kind);
      if (!setting || !s.kinds.includes(setting)) continue;
      const goal = a.kind === "pledge" && hub?.goal && hub.goal.id === a.goal
        ? { title: hub.goal.title, raisedUgnot: hub.goal.raisedUgnot, targetUgnot: hub.goal.targetUgnot, reached: hub.goal.raisedUgnot >= hub.goal.targetUgnot }
        : null;
      const text = alertFor(a as Activity, { who: await who(a.fan), pageUrl: url, unit: hub?.unit ?? "", goal });
      if (!text) continue;
      for (const ch of channelsOf(s)) {
        // One key per event, page and channel, the same however the blocks are read.
        enqueue(`${a.hash}:${a.event}:${page}:${ch}`, page, ch, ch === "discord" ? text.discord : text.plain, now());
      }
    }
  }
  return Math.min(through, upTo);
}

/** Queues the 48 h and 8 h reminders for open goals of pages that asked for them. */
async function queueReminders(): Promise<void> {
  for (const s of subscribedPages()) {
    if (!s.kinds.includes("reminder")) continue;
    const hub = await getHubPage(s.page).catch(() => null);
    const g = hub?.goal;
    if (!hub || !g || g.status !== "open") continue;
    const hoursLeft = ((g.deadline - hub.height) * config.blockSeconds) / 3600;
    const mark: 48 | 8 | null = hoursLeft <= 0 ? null : hoursLeft <= 8 ? 8 : hoursLeft <= 48 ? 48 : null;
    if (!mark) continue;
    const text = reminderFor(g.title, mark, g.raisedUgnot, g.targetUgnot, await pageUrl(s.page));
    for (const ch of channelsOf(s)) enqueue(`goal:${s.page}:${g.id}:${mark}:${ch}`, s.page, ch, ch === "discord" ? text.discord : text.plain, now());
  }
}

async function deliver(): Promise<void> {
  for (const d of due(now())) {
    // Claim the row first, so a second process can never send it too.
    if (!claim(d, now(), CLAIM_SECONDS)) continue;
    if (!takeLease(holder, now(), LEASE_SECONDS)) return;
    const s = getSettings(d.page);
    const target = d.channel === "discord" ? s?.discord : s?.telegramChat;
    if (!s || !target) {
      dropDelivery(d);
      continue;
    }
    const r: SendResult = d.channel === "discord" ? await sendDiscord(target, d.text) : await sendTelegram(target, d.text);
    if (r.kind === "sent") delivered(d, now());
    else if (r.kind === "retry") {
      if (!retryLater(d, now(), r.afterSeconds)) noteProblem(d.page, `Some ${d.channel === "discord" ? "Discord" : "Telegram"} alerts couldn't be delivered after several tries.`, now());
    } else disableChannel(d.page, d.channel, r.why, now());
  }
}

type TgUpdate = { update_id: number; message?: { chat?: { id?: number; type?: string }; text?: string } };

/** Handles /start <code> and /stop sent to the bot. */
async function telegramUpdates(): Promise<void> {
  if (!telegramReady()) return;
  const offset = Number(getState("tg_offset") ?? "0");
  const a = await telegram<TgUpdate[]>("getUpdates", { offset, timeout: 0, allowed_updates: ["message"] }).catch(() => null);
  if (!a?.ok || !a.result) return;
  for (const u of a.result) {
    setState("tg_offset", String(u.update_id + 1));
    const chat = u.message?.chat;
    const text = (u.message?.text ?? "").trim();
    if (!chat?.id || chat.type !== "private") continue;
    const start = /^\/start(?:@\w+)?\s+([\w-]{8,40})$/.exec(text);
    if (start) {
      const page = spendTelegramCode(start[1], now());
      if (page) {
        setTelegramChat(page, String(chat.id), now());
        await telegram("sendMessage", { chat_id: chat.id, text: `Noren alerts are on for ${await pageUrl(page)}. Send /stop to switch them off.` }).catch(() => null);
      } else {
        await telegram("sendMessage", { chat_id: chat.id, text: "That link has expired. Open Studio and press Connect Telegram again." }).catch(() => null);
      }
    } else if (/^\/stop/.test(text)) {
      const n = unlinkTelegramChat(String(chat.id), now());
      await telegram("sendMessage", { chat_id: chat.id, text: n ? "Noren alerts are off. Connect again from Studio any time." : "No Noren alerts were on for this chat." }).catch(() => null);
    } else if (/^\/start/.test(text)) {
      await telegram("sendMessage", { chat_id: chat.id, text: "Open Studio on Noren and press Connect Telegram to get alerts for your page." }).catch(() => null);
    }
  }
}

let lastReminder = 0;

/** One pass of the worker. Exported for tests and for a manual run. */
export async function tick(): Promise<void> {
  if (!takeLease(holder, now(), LEASE_SECONDS)) return;
  const head = await latestHeight();
  const saved = getState("cursor");
  if (saved === null) {
    setState("cursor", String(head));
  } else if (head > Number(saved)) {
    const upTo = Math.min(head, Number(saved) + MAX_BLOCKS_PER_TICK);
    const through = await queueEvents(Number(saved), upTo);
    if (through > Number(saved)) setState("cursor", String(through));
  }
  if (Date.now() - lastReminder > REMINDER_EVERY_MS) {
    lastReminder = Date.now();
    await queueReminders();
  }
  if (!takeLease(holder, now(), LEASE_SECONDS)) return;
  await telegramUpdates();
  if (!takeLease(holder, now(), LEASE_SECONDS)) return;
  await deliver();
}

declare global {
  var norenAlertsStarted: boolean | undefined;
}

/** Starts the loop once per process (instrumentation.ts). */
export function startAlerts(): void {
  if (globalThis.norenAlertsStarted) return;
  globalThis.norenAlertsStarted = true;
  const loop = async () => {
    try {
      await tick();
    } catch (e) {
      console.error("alerts:", e instanceof Error ? e.message : "unknown error");
    } finally {
      setTimeout(loop, TICK_MS).unref?.();
    }
  };
  setTimeout(loop, 2_000).unref?.();
}
