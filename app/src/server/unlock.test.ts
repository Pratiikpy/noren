// The unlock service end to end, minus the chain: real secp256k1 signatures
// over Adena-shaped sign documents, a real SQLite file in a temporary folder,
// and the two chain reads (getHubPage, hasUnlocked) replaced by a fake hub.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { HubPage, PaidLink } from "@/lib/views";

import { sign, wallet, type Wallet } from "./test-wallet";

// The fake hub: which paid links a page has, and who unlocked what.
const hub = new Map<string, PaidLink[]>();
const unlocks = new Set<string>();
vi.mock("@/lib/chain", () => ({
  getHubPage: async (page: string) => (hub.has(page) ? ({ owner: page, paidLinks: hub.get(page) } as unknown as HubPage) : null),
  hasUnlocked: async (page: string, link: string, fan: string) => unlocks.has(`${page}|${link}|${fan}`),
}));

const dir = mkdtempSync(join(tmpdir(), "noren-unlock-"));
let svc: typeof import("./unlock");

beforeAll(async () => {
  process.env.NOREN_DATA_DIR = dir;
  process.env.NOREN_UNLOCK_KEY = Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 37 + 11) % 256)).toString("base64");
  svc = await import("./unlock");
});
afterAll(async () => {
  await (await import("./store")).closeStore();
  rmSync(dir, { recursive: true, force: true });
});

const SITE = "https://noren.test";
const owner = wallet();
const fan = wallet();
const stranger = wallet();


async function store(w: Wallet, page: string, link: string, url: string) {
  const { text } = await svc.challenge("set-link", page, link, SITE, url);
  return svc.setLink(sign(w, text), url);
}

async function open(w: Wallet, page: string, link: string) {
  const { text } = await svc.challenge("reveal", page, link, SITE);
  return svc.reveal(sign(w, text));
}

describe("unlock service", () => {
  it("puts the site in the text the wallet signs", async () => {
    const { text } = await svc.challenge("reveal", owner.address, "zine", SITE);
    expect(JSON.parse(text)).toMatchObject({ site: SITE, warning: `Only sign this on ${SITE}`, purpose: "reveal", link: "zine" });
  });

  it("refuses to store links for a wallet with no hub page", async () => {
    await expect(store(owner, owner.address, "zine", "https://example.com/z.pdf")).rejects.toMatchObject({ status: 404 });
  });

  it("stores, reports ready, and reveals only to the owner and payers", async () => {
    hub.set(owner.address, []);
    const { secretHash } = await store(owner, owner.address, "zine", "https://example.com/z.pdf");
    expect(secretHash).toMatch(/^[0-9a-f]{64}$/);
    expect(await svc.status(owner.address, "zine")).toMatchObject({ ready: false }); // not on chain yet
    hub.set(owner.address, [{ id: "zine", label: "Zine", priceUgnot: 1, secretHash, unlocks: 0 }]);
    expect(await svc.status(owner.address, "zine")).toEqual({ ready: true });

    expect(await open(owner, owner.address, "zine")).toEqual({ url: "https://example.com/z.pdf" });
    await expect(open(fan, owner.address, "zine")).rejects.toMatchObject({ status: 402 });
    unlocks.add(`${owner.address}|zine|${fan.address}`);
    expect(await open(fan, owner.address, "zine")).toEqual({ url: "https://example.com/z.pdf" });
  });

  it("refuses a stranger storing a page's link, a replay, a swapped purpose and another chain", async () => {
    await expect(store(stranger, owner.address, "zine", "https://evil.test/x")).rejects.toMatchObject({ status: 403 });

    const { text } = await svc.challenge("reveal", owner.address, "zine", SITE);
    const proof = sign(fan, text);
    await svc.reveal(proof);
    await expect(svc.reveal(proof)).rejects.toMatchObject({ status: 401 });

    const r = await svc.challenge("reveal", owner.address, "zine", SITE);
    await expect(svc.setLink(sign(owner, r.text), "https://example.com/other")).rejects.toMatchObject({ status: 401 });

    const c = await svc.challenge("reveal", owner.address, "zine", SITE);
    await expect(svc.reveal(sign(fan, c.text, "gnoland-1"))).rejects.toMatchObject({ status: 401 });
  });

  it("serves the URL that matches the hash on chain, and says when it cannot", async () => {
    const { secretHash: second } = await store(owner, owner.address, "zine", "https://example.com/z2.pdf");
    // Chain still names the first hash: the first URL is served.
    expect(await open(fan, owner.address, "zine")).toEqual({ url: "https://example.com/z.pdf" });
    hub.set(owner.address, [{ id: "zine", label: "Zine", priceUgnot: 1, secretHash: second, unlocks: 1 }]);
    expect(await open(fan, owner.address, "zine")).toEqual({ url: "https://example.com/z2.pdf" });
    // An owner who put a hash on chain without storing the URL: not ready, nothing to pay for.
    hub.set(owner.address, [{ id: "zine", label: "Zine", priceUgnot: 1, secretHash: "ab".repeat(32), unlocks: 1 }]);
    expect((await svc.status(owner.address, "zine")).ready).toBe(false);
  });

  it("holds a wallet that records the signing website to this site", async () => {
    const { secretHash } = await store(owner, owner.address, "zine2", "https://example.com/zine2");
    hub.set(owner.address, [{ id: "zine2", label: "Zine 2", priceUgnot: 1, secretHash, unlocks: 0 }]);
    const ok = await svc.challenge("reveal", owner.address, "zine2", SITE);
    await expect(svc.reveal(sign(owner, ok.text, "onyx-1", SITE))).resolves.toEqual({ url: "https://example.com/zine2" });
    const relayed = await svc.challenge("reveal", owner.address, "zine2", SITE);
    await expect(svc.reveal(sign(owner, relayed.text, "onyx-1", "https://n0ren.example"))).rejects.toMatchObject({ status: 401 });
  });

  it("refuses malformed requests with a client error, never a crash", async () => {
    await expect(svc.challenge("steal", owner.address, "zine", SITE)).rejects.toThrow(svc.ServiceError);
    // A set-link challenge must carry the address, shown to the signer, and a proof stores only that address.
    await expect(svc.challenge("set-link", owner.address, "zine", SITE)).rejects.toThrow(svc.ServiceError);
    const c = await svc.challenge("set-link", owner.address, "zine", SITE, "https://example.com/real");
    expect(c.text).toContain("https://example.com/real");
    await expect(svc.setLink(sign(owner, c.text), "https://evil.example/phish")).rejects.toMatchObject({ status: 403 });
    await expect(svc.challenge("reveal", "nope", "zine", SITE)).rejects.toThrow(svc.ServiceError);
    await expect(svc.challenge("reveal", owner.address, "Bad Id", SITE)).rejects.toThrow(svc.ServiceError);
    return expect(svc.reveal({ signed: { chain_id: "onyx-1", msgs: [null] }, signature: { pubKey: { value: "x" }, signature: "y" } })).rejects.toMatchObject({ status: 401 });
  });
});
