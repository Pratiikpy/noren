// Saving alert settings over the real store with real owner signatures: when
// the alerts move to another channel or are switched off, the channel that
// loses them is told (S-25), so a change the owner did not make is noticed.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { bindingFor, savePayload, sha256Hex } from "@/lib/alerts-binding";
import type { HubPage } from "@/lib/views";

import { sign, wallet } from "./test-wallet";

const owner = wallet();
vi.mock("@/lib/chain", () => ({
  getHubPage: async (page: string) => (page === owner.address ? ({ owner: page } as unknown as HubPage) : null),
}));

const A = "https://discord.com/api/webhooks/111111111111111111/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B = "https://discord.com/api/webhooks/222222222222222222/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const SITE = "https://noren.test";
const posts: { url: string; content: string }[] = [];
const dir = mkdtempSync(join(tmpdir(), "noren-alerts-save-"));
let alerts: typeof import("./alerts");
let unlock: typeof import("./unlock");

beforeAll(async () => {
  process.env.NOREN_DATA_DIR = dir;
  process.env.NOREN_UNLOCK_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 29 + 3) % 256)).toString("base64");
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    posts.push({ url: url.split("?")[0], content: (JSON.parse(init.body) as { content: string }).content });
    return new Response(null, { status: 204 });
  });
  alerts = await import("./alerts");
  unlock = await import("./unlock");
});
afterAll(async () => {
  vi.unstubAllGlobals();
  await (await import("./store")).closeStore();
  rmSync(dir, { recursive: true, force: true });
});

async function save(kinds: string[], discord: string | undefined) {
  const binding = bindingFor("save", await sha256Hex(savePayload(kinds, discord)));
  const { text } = await unlock.challenge("alerts", owner.address, binding, SITE);
  return alerts.saveAlerts(sign(owner, text), kinds, discord);
}

describe("saving alert settings", () => {
  it("tests a new channel, and tells the old one when alerts move or stop", async () => {
    await save(["tip"], A);
    expect(posts).toEqual([{ url: A, content: expect.stringMatching(/alerts are on for this channel/) }]);

    posts.length = 0;
    await save(["tip"], B);
    expect(posts.map((p) => p.url)).toEqual([B, A]);
    expect(posts[1].content).toMatch(/now go to another Discord channel/);

    posts.length = 0;
    await save(["tip", "pledge"], undefined); // keep the channel: nobody is told anything
    expect(posts).toEqual([]);

    await save(["tip"], "");
    expect(posts).toEqual([{ url: B, content: expect.stringMatching(/switched off for this channel/) }]);
  });
});
