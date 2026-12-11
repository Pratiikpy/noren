import "server-only";

// The app server's own small store (ARCHITECTURE: "Unlock service"):
// single-use challenges, paid-link URLs sealed with AES-256-GCM, and the
// alert settings and outbox (alerts-store.ts). It uses
// Node's built-in SQLite, one file under NOREN_DATA_DIR (default app/.data,
// kept out of git). Nothing here is needed to read a page or move money;
// losing it only means owners re-enter their paid-link URLs.

import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { ServiceError } from "./errors";
import { parseKey, type Sealed } from "./linkcrypto";

let db: DatabaseSync | null = null;

export function database(): DatabaseSync {
  if (db) return db;
  const dir = process.env.NOREN_DATA_DIR || join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "noren.db");
  // Everything the database writes (its WAL and SHM files too) is for this
  // user only: sealed URLs, webhooks and which wallet asked for alerts.
  const umask = process.umask(0o077);
  try {
    db = new DatabaseSync(file);
  } finally {
    process.umask(umask);
  }
  for (const f of [dir, file, `${file}-wal`, `${file}-shm`]) {
    try {
      chmodSync(f, f === dir ? 0o700 : 0o600);
    } catch {
      /* the file may not exist yet, or the file system has no modes; the key still protects the URLs */
    }
  }
  db.exec(`
    PRAGMA journal_mode = WAL;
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
export function saveChallenge(c: Challenge, now: number): void {
  const d = database();
  // Expired and spent challenges are of no further use; only live ones are kept.
  d.prepare("DELETE FROM challenges WHERE exp < ? OR used = 1").run(now);
  d.prepare("INSERT INTO challenges (nonce, text, purpose, page, link, exp) VALUES (?, ?, ?, ?, ?, ?)").run(c.nonce, c.text, c.purpose, c.page, c.link, c.exp);
}

/**
 * Spends a challenge: returns it only if it exists, is unexpired and unused,
 * and marks it used in the same statement, so a proof works exactly once.
 */
export function spendChallenge(nonce: string, now: number): Challenge | null {
  const d = database();
  const r = d.prepare("UPDATE challenges SET used = 1 WHERE nonce = ? AND used = 0 AND exp >= ?").run(nonce, now);
  if (Number(r.changes) !== 1) return null;
  const row = d.prepare("SELECT nonce, text, purpose, page, link, exp FROM challenges WHERE nonce = ?").get(nonce) as Challenge | undefined;
  return row ?? null;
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
export function saveLink(page: string, link: string, hash: string, s: Sealed, now: number, onChain: Map<string, string>): void {
  const d = database();
  for (const row of d.prepare("SELECT DISTINCT link FROM links WHERE page = ?").all(page) as { link: string }[]) {
    if (row.link !== link && !onChain.has(row.link)) d.prepare("DELETE FROM links WHERE page = ? AND link = ?").run(page, row.link);
  }
  const keep = onChain.get(link) ?? "";
  const old = d.prepare("SELECT hash FROM links WHERE page = ? AND link = ? AND hash != ? ORDER BY created DESC").all(page, link, keep) as { hash: string }[];
  for (const r of old.slice(VERSIONS_PER_LINK - 1)) d.prepare("DELETE FROM links WHERE page = ? AND link = ? AND hash = ?").run(page, link, r.hash);
  const distinct = d.prepare("SELECT COUNT(DISTINCT link) AS n FROM links WHERE page = ? AND link != ?").get(page, link) as { n: number };
  if (Number(distinct.n) >= LINKS_PER_PAGE) throw new ServiceError(409, "This page already has the most paid links it can hold.");
  d.prepare("INSERT OR REPLACE INTO links (page, link, hash, salt, iv, ciphertext, tag, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(page, link, hash, "", s.iv, s.ciphertext, s.tag, now);
}

export function findLink(page: string, link: string, hash: string): Sealed | null {
  const row = database().prepare("SELECT iv, ciphertext, tag FROM links WHERE page = ? AND link = ? AND hash = ?").get(page, link, hash) as Sealed | undefined;
  return row ?? null;
}

/** Closes the database (tests, and a clean shutdown). */
export function closeStore(): void {
  db?.close();
  db = null;
}
