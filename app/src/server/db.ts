import "server-only";

// The app server's database connection. One code path for both places it runs:
//   - a long-running server (self-hosted, local dev, tests): a SQLite file under
//     NOREN_DATA_DIR (default app/.data), kept private to this user;
//   - a serverless host (Vercel), where the disk does not survive between
//     requests: a hosted libSQL database (Turso) named by TURSO_DATABASE_URL,
//     with TURSO_AUTH_TOKEN.
// Both are SQLite and run the same SQL. The local file uses Node's built-in
// node:sqlite; the hosted database uses @libsql/client, which is loaded only
// when it is needed.

import { chmodSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";

import type { Client } from "@libsql/client";

/** The values the store binds: both drivers accept these. */
type InArgs = (string | number | bigint | null)[];

export type Row = Record<string, unknown>;

export interface Db {
  /** Runs one statement and returns how many rows it changed. */
  run(sql: string, args?: InArgs): Promise<number>;
  /** The first row, or undefined. */
  get<T = Row>(sql: string, args?: InArgs): Promise<T | undefined>;
  all<T = Row>(sql: string, args?: InArgs): Promise<T[]>;
  /** Several statements separated by semicolons, no arguments. */
  exec(script: string): Promise<void>;
  /** Where the data lives: a local file path, or null for a hosted database. */
  readonly file: string | null;
  close(): void;
}

function plain<T>(row: unknown): T {
  return { ...(row as object) } as T;
}

function fromFile(db: DatabaseSync, file: string): Db {
  return {
    file,
    async run(sql, args = []) {
      return Number(db.prepare(sql).run(...args).changes);
    },
    async get(sql, args = []) {
      const row = db.prepare(sql).get(...args);
      return row ? plain(row) : undefined;
    },
    async all(sql, args = []) {
      return db.prepare(sql).all(...args).map((r) => plain(r));
    },
    async exec(script) {
      db.exec(script);
    },
    close() {
      db.close();
    },
  };
}

function fromLibsql(client: Client): Db {
  return {
    file: null,
    async run(sql, args = []) {
      return (await client.execute({ sql, args })).rowsAffected;
    },
    async get(sql, args = []) {
      const rs = await client.execute({ sql, args });
      return rs.rows.length ? plain(rs.rows[0]) : undefined;
    },
    async all(sql, args = []) {
      return (await client.execute({ sql, args })).rows.map((r) => plain(r));
    },
    async exec(script) {
      await client.executeMultiple(script);
    },
    close() {
      client.close();
    },
  };
}

/** True when this server keeps its data in a hosted database rather than a local file. */
export function hosted(): boolean {
  return !!process.env.TURSO_DATABASE_URL;
}

/** Opens the configured database. Callers keep the one instance (store.ts). */
export async function openDb(): Promise<Db> {
  const url = process.env.TURSO_DATABASE_URL;
  if (url) {
    const { createClient } = await import("@libsql/client");
    return fromLibsql(createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN }));
  }
  const dir = process.env.NOREN_DATA_DIR || join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "noren.db");
  // Everything the database writes (its WAL and SHM files too) is for this
  // user only: sealed URLs, webhooks and which wallet asked for alerts.
  const { DatabaseSync: Sqlite } = await import("node:sqlite");
  const umask = process.umask(0o077);
  let db: DatabaseSync;
  try {
    db = new Sqlite(file);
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
  return fromFile(db, file);
}
