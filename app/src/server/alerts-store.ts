import "server-only";

// Storage for alerts (F17). Settings are per page; the Discord webhook URL is
// sealed with the server key, because anyone holding it can post to that
// channel. The outbox holds each delivery once (a unique dedupe key), so a
// re-read of the same block never sends twice.

import { randomBytes } from "node:crypto";

import { open, seal } from "./linkcrypto";
import { database, unlockKey } from "./store";

export const ALERT_KINDS = ["tip", "pledge", "unlock", "ema", "reminder"] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export type Channel = "discord" | "telegram";

export type AlertSettings = {
  page: string;
  kinds: AlertKind[];
  discord: string | null;
  telegramChat: string | null;
  /** Why a channel was switched off (a dead webhook, a blocked bot), shown in Studio. */
  problem: string | null;
};

type Row = {
  page: string;
  kinds: string;
  d_salt: string | null;
  d_iv: string | null;
  d_ciphertext: string | null;
  d_tag: string | null;
  tg_chat: string | null;
  problem: string | null;
};

const aad = (page: string) => `alerts|${page}`;

function key(): Buffer {
  const k = unlockKey();
  if (!k) throw new Error("NOREN_UNLOCK_KEY is not set");
  return k;
}

function parseKinds(raw: string): AlertKind[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((k): k is AlertKind => (ALERT_KINDS as readonly string[]).includes(k as string)) : [];
  } catch {
    return [];
  }
}

function fromRow(r: Row): AlertSettings {
  let discord: string | null = null;
  let problem = r.problem;
  if (r.d_iv && r.d_ciphertext && r.d_tag) {
    try {
      discord = open(key(), { iv: r.d_iv, ciphertext: r.d_ciphertext, tag: r.d_tag }, aad(r.page));
    } catch (e) {
      // A changed server key: the webhook can't be opened, so Discord alerts
      // stop. Say so in Studio instead of dropping it without a word.
      console.error("alerts: a Discord webhook could not be opened", r.page, e instanceof Error ? e.message : e);
      discord = null;
      problem ??= "Your Discord channel can't be reached from this Noren server any more. Connect it again in Studio.";
    }
  }
  return { page: r.page, kinds: parseKinds(r.kinds), discord, telegramChat: r.tg_chat, problem };
}

export function getSettings(page: string): AlertSettings | null {
  const r = database().prepare("SELECT * FROM alert_settings WHERE page = ?").get(page) as Row | undefined;
  return r ? fromRow(r) : null;
}

/** Every page that has at least one channel. */
export function subscribedPages(): AlertSettings[] {
  const rows = database().prepare("SELECT * FROM alert_settings WHERE d_ciphertext IS NOT NULL OR tg_chat IS NOT NULL").all() as Row[];
  return rows.map(fromRow);
}

/** Saves an owner's choices. discord: a URL to set, null to remove, undefined to keep. */
export function saveSettings(page: string, kinds: AlertKind[], discord: string | null | undefined, now: number): void {
  const d = database();
  const existing = d.prepare("SELECT * FROM alert_settings WHERE page = ?").get(page) as Row | undefined;
  let sealed: { iv: string | null; ciphertext: string | null; tag: string | null } = existing
    ? { iv: existing.d_iv, ciphertext: existing.d_ciphertext, tag: existing.d_tag }
    : { iv: null, ciphertext: null, tag: null };
  if (discord === null) sealed = { iv: null, ciphertext: null, tag: null };
  else if (discord !== undefined) sealed = seal(key(), discord, aad(page));
  d.prepare(
    `INSERT INTO alert_settings (page, kinds, d_salt, d_iv, d_ciphertext, d_tag, tg_chat, problem, updated)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?)
     ON CONFLICT(page) DO UPDATE SET kinds = excluded.kinds, d_salt = excluded.d_salt, d_iv = excluded.d_iv,
       d_ciphertext = excluded.d_ciphertext, d_tag = excluded.d_tag, problem = NULL, updated = excluded.updated`,
  ).run(page, JSON.stringify(kinds), null, sealed.iv, sealed.ciphertext, sealed.tag, existing?.tg_chat ?? null, now);
}

export function setTelegramChat(page: string, chat: string | null, now: number): void {
  const d = database();
  d.prepare(
    `INSERT INTO alert_settings (page, kinds, tg_chat, updated) VALUES (?, ?, ?, ?)
     ON CONFLICT(page) DO UPDATE SET tg_chat = excluded.tg_chat, problem = NULL, updated = excluded.updated`,
  ).run(page, JSON.stringify(ALERT_KINDS), chat, now);
}

/** Switches a channel off for a page and records why, for Studio to show. */
export function disableChannel(page: string, channel: Channel, problem: string, now: number): void {
  const set = channel === "discord" ? "d_salt = NULL, d_iv = NULL, d_ciphertext = NULL, d_tag = NULL" : "tg_chat = NULL";
  database().prepare(`UPDATE alert_settings SET ${set}, problem = ?, updated = ? WHERE page = ?`).run(problem, now, page);
  database().prepare("DELETE FROM alert_outbox WHERE page = ? AND channel = ?").run(page, channel);
}

/** Unlinks a Telegram chat from every page it was linked to (/stop). */
export function unlinkTelegramChat(chat: string, now: number): number {
  const r = database().prepare("UPDATE alert_settings SET tg_chat = NULL, updated = ? WHERE tg_chat = ?").run(now, chat);
  return Number(r.changes);
}

// ---------- Telegram link codes ----------

export const TG_CODE_SECONDS = 600;

export function newTelegramCode(page: string, now: number): string {
  const d = database();
  d.prepare("DELETE FROM alert_tg_codes WHERE exp < ? OR page = ?").run(now, page);
  const code = randomBytes(12).toString("base64url");
  d.prepare("INSERT INTO alert_tg_codes (code, page, exp) VALUES (?, ?, ?)").run(code, page, now + TG_CODE_SECONDS);
  return code;
}

/** The page a /start code was made for; the code works once. */
export function spendTelegramCode(code: string, now: number): string | null {
  const d = database();
  const row = d.prepare("SELECT page FROM alert_tg_codes WHERE code = ? AND exp >= ?").get(code, now) as { page: string } | undefined;
  d.prepare("DELETE FROM alert_tg_codes WHERE code = ?").run(code);
  return row?.page ?? null;
}

// ---------- outbox ----------

export type Delivery = { id: number; dedupe: string; page: string; channel: Channel; text: string; attempts: number };

/** Queues a delivery unless the same one was queued or sent before. */
export function enqueue(dedupe: string, page: string, channel: Channel, text: string, now: number): boolean {
  const d = database();
  if (d.prepare("SELECT 1 FROM alert_sent WHERE dedupe = ?").get(dedupe)) return false;
  const r = d.prepare("INSERT OR IGNORE INTO alert_outbox (dedupe, page, channel, text, next_at, created) VALUES (?, ?, ?, ?, ?, ?)").run(dedupe, page, channel, text, now, now);
  return Number(r.changes) === 1;
}

/** How many of one page's deliveries go out per pass, so one busy page can't hold up the rest. */
export const PER_PAGE = 5;

/** Due deliveries, oldest first, at most PER_PAGE from any one page. */
export function due(now: number, limit = 20): Delivery[] {
  return database()
    .prepare(
      `SELECT id, dedupe, page, channel, text, attempts FROM (
         SELECT *, ROW_NUMBER() OVER (PARTITION BY page ORDER BY id) AS n FROM alert_outbox WHERE next_at <= ?
       ) WHERE n <= ? ORDER BY id LIMIT ?`,
    )
    .all(now, PER_PAGE, limit) as Delivery[];
}

/** Reserves a due delivery for this process; false if another one took it first. */
export function claim(d: Delivery, now: number, seconds: number): boolean {
  const r = database().prepare("UPDATE alert_outbox SET next_at = ? WHERE id = ? AND next_at <= ?").run(now + seconds, d.id, now);
  return Number(r.changes) === 1;
}

/** Records something the owner should see in Studio, without switching a channel off. */
export function noteProblem(page: string, problem: string, now: number): void {
  database().prepare("UPDATE alert_settings SET problem = ?, updated = ? WHERE page = ?").run(problem, now, page);
}

export function delivered(d: Delivery, now: number): void {
  const db = database();
  db.prepare("INSERT OR IGNORE INTO alert_sent (dedupe, at) VALUES (?, ?)").run(d.dedupe, now);
  db.prepare("DELETE FROM alert_outbox WHERE id = ?").run(d.id);
  db.prepare("DELETE FROM alert_sent WHERE at < ?").run(now - 30 * 86_400);
}

export const MAX_ATTEMPTS = 8;

/**
 * Retries later with backoff (1, 2, 4, 8, 16, 32, 64 min, about two hours in
 * all), or gives up after MAX_ATTEMPTS and returns false so the owner is told.
 */
export function retryLater(d: Delivery, now: number, afterSeconds?: number): boolean {
  const db = database();
  if (d.attempts + 1 >= MAX_ATTEMPTS) {
    db.prepare("DELETE FROM alert_outbox WHERE id = ?").run(d.id);
    return false;
  }
  const wait = afterSeconds ?? 60 * 2 ** d.attempts;
  db.prepare("UPDATE alert_outbox SET attempts = attempts + 1, next_at = ? WHERE id = ?").run(now + wait, d.id);
  return true;
}

export function dropDelivery(d: Delivery): void {
  database().prepare("DELETE FROM alert_outbox WHERE id = ?").run(d.id);
}

// ---------- worker state ----------

export function getState(name: string): string | null {
  const r = database().prepare("SELECT value FROM alert_state WHERE name = ?").get(name) as { value: string } | undefined;
  return r?.value ?? null;
}

export function setState(name: string, value: string): void {
  database().prepare("INSERT INTO alert_state (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").run(name, value);
}

/**
 * Takes or renews the worker lease. Only one process sends alerts: a second
 * server (or a dev reload) waits until the holder stops renewing.
 */
export function takeLease(holder: string, now: number, seconds: number): boolean {
  const d = database();
  d.prepare("INSERT OR IGNORE INTO alert_state (name, value) VALUES ('lease', '|0')").run();
  // One statement, so two processes can never both take it.
  const r = d
    .prepare(
      `UPDATE alert_state SET value = ? WHERE name = 'lease'
       AND (substr(value, 1, instr(value, '|') - 1) = ? OR CAST(substr(value, instr(value, '|') + 1) AS INTEGER) <= ?)`,
    )
    .run(`${holder}|${now + seconds}`, holder, now);
  return Number(r.changes) === 1;
}
