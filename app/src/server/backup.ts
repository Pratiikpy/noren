import "server-only";

// Backups of the server's one store (FEAT-3). Paid-link addresses and alert
// settings exist only here: the chain holds a paid link's hash, never its
// address. With NOREN_BACKUP_DIR set, the server writes a consistent copy of
// the store there every NOREN_BACKUP_HOURS (default 6) and keeps the newest
// NOREN_BACKUP_KEEP (default 14). Sync that folder off the server (object
// storage, another machine): a copy on the same disk does not survive the disk.
// The copies hold sealed data only; they open with NOREN_UNLOCK_KEY, which is
// never written to them.
//
// To restore: stop the server, copy one backup to $NOREN_DATA_DIR/noren.db
// (removing noren.db-wal and noren.db-shm), and start it with the same
// NOREN_UNLOCK_KEY.

import { chmodSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { hosted } from "./db";
import { database } from "./store";

const NAME = /^noren-\d{8}T\d{6}Z\.db$/;

function hours(): number {
  const h = Number(process.env.NOREN_BACKUP_HOURS || "6");
  return Number.isFinite(h) && h >= 0.25 ? h : 6;
}

function keep(): number {
  const k = Math.trunc(Number(process.env.NOREN_BACKUP_KEEP || "14"));
  return Number.isFinite(k) && k >= 1 ? k : 14;
}

/** Writes one consistent copy of the store into dir and prunes old copies. Returns the file written. */
export async function backupNow(dir: string, now = new Date()): Promise<string> {
  const db = await database();
  // A hosted database (Turso) keeps its own point-in-time backups; there is no local file to copy.
  if (!db.file) throw new Error("this server's store is a hosted database; its provider keeps the backups");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const file = join(dir, `noren-${stamp}.db`);
  const umask = process.umask(0o077);
  try {
    // VACUUM INTO writes a consistent, compacted copy while the server keeps running.
    await db.run("VACUUM INTO ?", [file]);
  } finally {
    process.umask(umask);
  }
  try {
    chmodSync(file, 0o600);
  } catch {
    /* a file system without modes; the data inside is sealed */
  }
  prune(dir, keep());
  return file;
}

/** Removes all but the newest n backups (the names sort by time). */
export function prune(dir: string, n: number): string[] {
  const all = readdirSync(dir).filter((f) => NAME.test(f)).sort();
  const old = all.slice(0, Math.max(0, all.length - n));
  for (const f of old) rmSync(join(dir, f));
  return old;
}

let failures = 0;

/** Starts the schedule: a first copy a minute after start, then every few hours. */
export function startBackups(): void {
  if (hosted()) return; // a hosted database keeps its own backups
  const dir = process.env.NOREN_BACKUP_DIR;
  if (!dir) {
    console.warn("noren: NOREN_BACKUP_DIR is not set, so paid-link addresses and alert settings are not backed up");
    return;
  }
  const run = () =>
    backupNow(dir).then(
      (file) => {
        failures = 0;
        console.info(`noren: store backed up to ${file}`);
      },
      (e: unknown) => {
        failures++;
        console.error(`noren: store backup failed (${failures} in a row):`, e instanceof Error ? e.message : e);
      },
    );
  setTimeout(() => {
    void run();
    setInterval(() => void run(), hours() * 3_600_000).unref();
  }, 60_000).unref();
}
