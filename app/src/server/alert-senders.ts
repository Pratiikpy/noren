import "server-only";

import { DISCORD_WEBHOOK } from "@/lib/discord";
import { ServiceError } from "./errors";

// Delivering an alert to Discord (an owner's own channel webhook) or Telegram
// (the Noren bot, NOREN_TELEGRAM_BOT_TOKEN). Each answer is sorted into: sent,
// try again later, or gone for good (the webhook was deleted, the bot was
// blocked), so the worker can switch a dead channel off and say why.

const TIMEOUT_MS = 10_000;

export { DISCORD_WEBHOOK };

export type SendResult = { kind: "sent" } | { kind: "retry"; afterSeconds?: number } | { kind: "gone"; why: string };

export async function sendDiscord(webhook: string, content: string): Promise<SendResult> {
  if (!DISCORD_WEBHOOK.test(webhook)) return { kind: "gone", why: "The Discord webhook address isn't valid." };
  try {
    const res = await fetch(`${webhook}?wait=true`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // No mentions at all, whatever the text says, and no link previews
      // (flags 4 = SUPPRESS_EMBEDS).
      body: JSON.stringify({ content: content.slice(0, 1900), username: "Noren", allowed_mentions: { parse: [] }, flags: 4 }),
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return { kind: "sent" };
    if (res.status === 404 || res.status === 401 || res.status === 403) {
      return { kind: "gone", why: "Discord says the webhook no longer exists. Add a new one in Studio." };
    }
    if (res.status === 429) {
      const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
      return { kind: "retry", afterSeconds: Math.ceil(Number(body.retry_after ?? 5)) + 1 };
    }
    return { kind: "retry" };
  } catch {
    return { kind: "retry" };
  }
}

function telegramToken(): string | null {
  const t = process.env.NOREN_TELEGRAM_BOT_TOKEN;
  return t && /^\d+:[\w-]{30,}$/.test(t) ? t : null;
}

export function telegramReady(): boolean {
  return telegramToken() !== null;
}

type TgAnswer<T> = { ok: boolean; result?: T; error_code?: number; description?: string; parameters?: { retry_after?: number } };

export async function telegram<T>(method: string, body: Record<string, unknown>, timeoutMs = TIMEOUT_MS): Promise<TgAnswer<T>> {
  const token = telegramToken();
  if (!token) return { ok: false, description: "no bot token" };
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return (await res.json().catch(() => ({ ok: false }))) as TgAnswer<T>;
}

export async function sendTelegram(chat: string, text: string): Promise<SendResult> {
  if (!telegramReady()) return { kind: "retry", afterSeconds: 300 };
  try {
    // Plain text: nothing a fan writes is parsed as formatting.
    const a = await telegram("sendMessage", { chat_id: chat, text: text.slice(0, 3900), link_preview_options: { is_disabled: true } });
    if (a.ok) return { kind: "sent" };
    if (a.error_code === 403 || (a.error_code === 400 && /chat not found|user is deactivated/i.test(a.description ?? ""))) return { kind: "gone", why: "Telegram says the Noren bot can't message you any more (blocked or the chat is gone). Connect it again in Studio." };
    if (a.error_code === 429) return { kind: "retry", afterSeconds: (a.parameters?.retry_after ?? 5) + 1 };
    return { kind: "retry" };
  } catch {
    return { kind: "retry" };
  }
}

let botName: string | null = null;

/**
 * The bot's @username, for the t.me link; null when Telegram isn't set up on
 * this server. A Telegram that doesn't answer throws instead, so a passing
 * outage is never shown to the owner as "not set up".
 */
export async function telegramBotName(): Promise<string | null> {
  if (!telegramReady()) return null;
  if (botName) return botName;
  const a = await telegram<{ username?: string }>("getMe", {});
  if (!a?.ok || !a.result?.username) throw new ServiceError(502, "Telegram didn't answer just now. Try again in a moment.");
  botName = a.result.username;
  return botName;
}
