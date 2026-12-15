import "server-only";

// The app server's own small store (ARCHITECTURE: "Unlock service"):
// single-use challenges, paid-link URLs sealed with AES-256-GCM, and the
// alert settings and outbox (alerts-store.ts). It is SQLite through db.ts: a
// file under NOREN_DATA_DIR (default app/.data, kept out of git) on a
// long-running server, or a hosted libSQL database on a serverless host.
// Nothing here is needed to read a page or move money; losing it only means
// owners re-enter their paid-link URLs.

import { type Db, hosted, openDb } from "./db";
import { ServiceError } from "./errors";
import { parseKey, type Sealed } from "./linkcrypto";

let ready: Promise<Db> | null = null;

/** The store, opened once per process with its tables in place. */
export function database(): Promise<Db> {
  ready ??= init().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

async function init(): Promise<Db> {
  const db = await openDb();
  // WAL suits one long-running server writing a local file; a hosted database manages its own journal.
  if (!hosted()) await db.exec("PRAGMA journal_mode = WAL;");
  await db.exec(`
    CREATE TABLE IF NOT EXISTS challenges (
      nonce   TEXT PRIMARY KEY,
      text    TEXT NOT NULL,
      purpose TEXT NOT NULL,
      page    TEXT NOT NULL,
      link    TEXT NOT NULL,
      exp     INTEGER NOT NULL,
      used    INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS links (
      page       TEXT NOT NULL,
      link       TEXT NOT NULL,
      hash       TEXT NOT NULL,
      salt       TEXT NOT NULL,
      iv         TEXT NOT NULL,
      ciphertext TEXT NOT NULL,
      tag        TEXT NOT NULL,
      created    INTEGER NOT NULL,
      PRIMARY KEY (page, link, hash)
    );
    CREATE INDEX IF NOT EXISTS challenges_exp ON challenges (exp);
    -- Alerts (F17, alerts-store.ts): what each owner asked for, where to send
    -- it (the Discord webhook sealed like a paid link), the outbox, and the
    -- worker's cursor and lease.
    CREATE TABLE IF NOT EXISTS alert_settings (
      page        TEXT PRIMARY KEY,
      kinds       TEXT NOT NULL,
      d_salt      TEXT, d_iv TEXT, d_ciphertext TEXT, d_tag TEXT,
      tg_chat     TEXT,
      problem     TEXT,
      updated     INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS alert_outbox (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      dedupe   TEXT NOT NULL UNIQUE,
      page     TEXT NOT NULL,
      channel  TEXT NOT NULL,
      text     TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_at  INTEGER NOT NULL,
      created  INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS alert_outbox_due ON alert_outbox (next_at);
    CREATE TABLE IF NOT EXISTS alert_sent (dedupe TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS alert_state (name TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS alert_tg_codes (code TEXT PRIMARY KEY, page TEXT NOT NULL, exp INTEGER NOT NULL);
    -- Salts are no longer kept (linkcrypto.ts); clear any an earlier version stored.
    UPDATE links SET salt = '' WHERE salt <> '';
    UPDATE alert_settings SET d_salt = NULL WHERE d_salt IS NOT NULL;
  `);
  return db;
}

/** The server's sealing key, or null when paid links are not set up here. */
export function unlockKey(): Buffer | null {
  return parseKey(process.env.NOREN_UNLOCK_KEY);
}

export type Challenge = { nonce: string; text: string; purpose: string; page: string; link: string; exp: number };

/**
 * Stores an issued challenge. The table stays bounded without a per-page cap
 * (which would let anyone lock a page's buyers out): the global rate limit in
 * http.ts times the 5-minute expiry bounds the live rows, and expired ones are
 * deleted here.
 */
export async function saveChallenge(c: Challenge, now: number): Promise<void> {
  const d = await database();
  // Expired and spent challenges are of no further use; only live ones are kept.
  await d.run("DELETE FROM challenges WHERE exp < ? OR used = 1", [now]);
  await d.run("INSERT INTO challenges (nonce, text, purpose, page, link, exp) VALUES (?, ?, ?, ?, ?, ?)", [c.nonce, c.text, c.purpose, c.page, c.link, c.exp]);
}

/**
 * Spends a challenge: returns it only if it exists, is unexpired and unused,
 * and marks it used in the same statement, so a proof works exactly once,
 * even when two requests race (RETURNING hands the row to the one that won).
 */
export async function spendChallenge(nonce: string, now: number): Promise<Challenge | null> {
  const d = await database();
  const row = await d.get<Challenge>(
    "UPDATE challenges SET used = 1 WHERE nonce = ? AND used = 0 AND exp >= ? RETURNING nonce, text, purpose, page, link, exp",
    [nonce, now],
  );
  return row ? { ...row, exp: Number(row.exp) } : null;
}

/** Sealed versions kept per link (the one on chain plus recent ones). */
export const VERSIONS_PER_LINK = 3;
/** Distinct links stored per page: the hub allows 10, plus one being added. */
export const LINKS_PER_PAGE = 11;

/**
 * Stores a sealed URL. Before that it forgets what can no longer be served:
 * links the page no longer has on chain, and all but the newest versions of
 * this link (keeping the one on chain). That bounds what any page, owner or
 * not, can make the server keep.
 */
export async function saveLink(page: string, link: string, hash: string, s: Sealed, now: number, onChain: Map<string, string>): Promise<void> {
  const d = await database();
  for (const row of await d.all<{ link: string }>("SELECT DISTINCT link FROM links WHERE page = ?", [page])) {
    if (row.link !== link && !onChain.has(row.link)) await d.run("DELETE FROM links WHERE page = ? AND link = ?", [page, row.link]);
  }
  const keep = onChain.get(link) ?? "";
  const old = await d.all<{ hash: string }>("SELECT hash FROM links WHERE page = ? AND link = ? AND hash != ? ORDER BY created DESC", [page, link, keep]);
  for (const r of old.slice(VERSIONS_PER_LINK - 1)) await d.run("DELETE FROM links WHERE page = ? AND link = ? AND hash = ?", [page, link, r.hash]);
  const distinct = await d.get<{ n: number }>("SELECT COUNT(DISTINCT link) AS n FROM links WHERE page = ? AND link != ?", [page, link]);
  if (Number(distinct?.n ?? 0) >= LINKS_PER_PAGE) throw new ServiceError(409, "This page already has the most paid links it can hold.");
  await d.run("INSERT OR REPLACE INTO links (page, link, hash, salt, iv, ciphertext, tag, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [
    page, link, hash, "", s.iv, s.ciphertext, s.tag, now,
  ]);
}

export async function findLink(page: string, link: string, hash: string): Promise<Sealed | null> {
  const d = await database();
  return (await d.get<Sealed>("SELECT iv, ciphertext, tag FROM links WHERE page = ? AND link = ? AND hash = ?", [page, link, hash])) ?? null;
}

/** Closes the database (tests, and a clean shutdown). */
export async function closeStore(): Promise<void> {
  const open = ready;
  ready = null;
  if (open) (await open.catch(() => null))?.close();
}
