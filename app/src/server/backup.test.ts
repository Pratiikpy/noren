import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Backups of the server's store (FEAT-3): a consistent copy that opens on its
// own, and only the newest few kept.
const data = mkdtempSync(join(tmpdir(), "noren-bk-data-"));
const out = mkdtempSync(join(tmpdir(), "noren-bk-out-"));
let backup: typeof import("./backup");
let store: typeof import("./store");

beforeAll(async () => {
  process.env.NOREN_DATA_DIR = data;
  store = await import("./store");
  backup = await import("./backup");
  await store.database();
});

afterAll(async () => {
  await store.closeStore();
  rmSync(data, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
});

describe("store backups", () => {
  it("writes a copy that opens on its own and holds the store's tables", async () => {
    const file = await backup.backupNow(out, new Date("2026-12-11T08:30:00.123Z"));
    expect(file.endsWith("noren-20261211T083000Z.db")).toBe(true);
    const copy = new DatabaseSync(file);
    const tables = copy.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String((r as { name: string }).name));
    copy.close();
    expect(tables).toContain("links");
  });

  it("keeps only the newest copies and leaves other files alone", () => {
    for (const s of ["20261201T000000Z", "20261202T000000Z", "20261203T000000Z"]) writeFileSync(join(out, `noren-${s}.db`), "");
    writeFileSync(join(out, "notes.txt"), "mine");
    const removed = backup.prune(out, 2);
    expect(removed).toEqual(["noren-20261201T000000Z.db", "noren-20261202T000000Z.db"]);
    expect(readdirSync(out).sort()).toEqual(["noren-20261203T000000Z.db", "noren-20261211T083000Z.db", "notes.txt"]);
    expect(existsSync(join(out, "notes.txt"))).toBe(true);
  });
});
