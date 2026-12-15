import "server-only";

// The owner's side of alerts (F17). Reading the switches needs nothing (they
// hold no secret); every change needs a signed Noren challenge with purpose
// "alerts" from the page's owner, and a new Discord webhook must take a test
// message before it is saved.

import { bindingFor, savePayload, sha256Hex } from "@/lib/alerts-binding";
import { getHubPage } from "@/lib/chain";
import { isAddress } from "@/lib/gno";

import { DISCORD_WEBHOOK, sendDiscord, sendTelegram, telegramBotName, telegramReady } from "./alert-senders";
import { ALERT_KINDS, getSettings, newTelegramCode, saveSettings, setTelegramChat, TG_CODE_SECONDS, type AlertKind } from "./alerts-store";
import { ServiceError } from "./errors";
import { unlockKey } from "./store";
import { spend } from "./unlock";

const now = () => Math.floor(Date.now() / 1000);

export type AlertStatus = {
  kinds: AlertKind[];
  discord: boolean;
  telegram: boolean;
  telegramReady: boolean;
  problem: string | null;
  ready: boolean;
};

function ready(): void {
  if (!unlockKey()) throw new ServiceError(503, "Alerts aren't set up on this Noren server yet.");
}

export async function alertStatus(page: unknown): Promise<AlertStatus> {
  if (typeof page !== "string" || !isAddress(page)) throw new ServiceError(400, "Not a page address.");
  if (!unlockKey()) return { kinds: [...ALERT_KINDS], discord: false, telegram: false, telegramReady: false, problem: null, ready: false };
  const s = await getSettings(page);
  return {
    kinds: s ? s.kinds : [...ALERT_KINDS],
    discord: !!s?.discord,
    telegram: !!s?.telegramChat,
    telegramReady: telegramReady(),
    problem: s?.problem ?? null,
    ready: true,
  };
}

/** The signer must own a page on the hub and have signed for exactly this change; returns its address. */
async function owner(proof: unknown, binding: string): Promise<string> {
  ready();
  const { signer, page, link } = await spend(proof, "alerts");
  if (signer !== page) throw new ServiceError(403, "Only the page's owner can change its alerts.");
  if (link !== binding) throw new ServiceError(401, "That signature was for a different change. Try again.");
  if (!(await getHubPage(page))) throw new ServiceError(404, "This wallet has no page on the Noren hub.");
  return page;
}

function checkKinds(kinds: unknown): AlertKind[] {
  if (!Array.isArray(kinds) || kinds.length > ALERT_KINDS.length) throw new ServiceError(400, "Choose which alerts you want.");
  const out = kinds.filter((k): k is AlertKind => (ALERT_KINDS as readonly string[]).includes(k as string));
  if (out.length !== kinds.length) throw new ServiceError(400, "Unknown alert kind.");
  return [...new Set(out)];
}

/**
 * Saves the switches and, when given, the Discord webhook: a string sets it
 * (after a test message goes through), "" removes it, absent keeps it.
 */
export async function saveAlerts(proof: unknown, kinds: unknown, discord: unknown): Promise<AlertStatus> {
  const k = checkKinds(kinds);
  if (discord !== undefined && typeof discord !== "string") throw new ServiceError(400, "The Discord webhook must be text.");
  const page = await owner(proof, bindingFor("save", await sha256Hex(savePayload(k, discord as string | undefined))));
  let webhook: string | null | undefined;
  if (discord === "") webhook = null;
  else if (typeof discord === "string") {
    const url = discord.trim();
    if (!DISCORD_WEBHOOK.test(url)) throw new ServiceError(400, "That isn't a Discord webhook link. In Discord: channel settings → Integrations → Webhooks → Copy Webhook URL.");
    const test = await sendDiscord(url, "Noren alerts are on for this channel. You'll hear about tips, pledges, wishes and goal deadlines here.");
    if (test.kind === "gone") throw new ServiceError(400, "Discord didn't accept that webhook. Check the link and try again.");
    if (test.kind === "retry") throw new ServiceError(502, "Discord didn't answer. Try again in a moment.");
    webhook = url;
  }
  const before = (await getSettings(page))?.discord ?? null;
  await saveSettings(page, k, webhook, now());
  // Tell the channel that is losing the alerts, so a change the owner did not
  // make (a signature relayed by a look-alike site, S-25) cannot go unnoticed.
  if (before && webhook !== undefined && webhook !== before) {
    await sendDiscord(before, webhook === null
      ? "Noren alerts for this page were switched off for this channel. If you didn't do this, open Studio on Noren and connect the channel again."
      : "Noren alerts for this page now go to another Discord channel. If you didn't do this, open Studio on Noren and connect this channel again.").catch((e: unknown) => {
      // The old channel is the one that must hear about it: never lose that silently.
      console.error("alerts: the change notice to the earlier Discord channel failed", page, e instanceof Error ? e.message : e);
    });
  }
  return alertStatus(page);
}

/** A one-time t.me link that connects the owner's Telegram chat to their page. */
export async function telegramLink(proof: unknown): Promise<{ url: string; expiresIn: number }> {
  const page = await owner(proof, bindingFor("telegram"));
  const bot = await telegramBotName();
  if (!bot) throw new ServiceError(503, "Telegram alerts aren't set up on this Noren server yet.");
  return { url: `https://t.me/${bot}?start=${await newTelegramCode(page, now())}`, expiresIn: TG_CODE_SECONDS };
}

export async function telegramOff(proof: unknown): Promise<AlertStatus> {
  const page = await owner(proof, bindingFor("telegram-off"));
  const before = (await getSettings(page))?.telegramChat ?? null;
  await setTelegramChat(page, null, now());
  if (before) {
    await sendTelegram(before, "Noren alerts for your page were switched off for this chat. If you didn't do this, open Studio on Noren and connect Telegram again.").catch((e: unknown) => {
      console.error("alerts: the change notice to the earlier Telegram chat failed", page, e instanceof Error ? e.message : e);
    });
  }
  return alertStatus(page);
}
