// Runs against a live chain with the Noren realms: a local gnodev by default
// (see scripts/dev-chain.sh). Skipped when the chain does not answer.
import { beforeAll, describe, expect, it, vi } from "vitest";

const RPC = process.env.NOREN_TEST_RPC ?? "http://127.0.0.1:26657";
const TEST1 = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";

let up = false;
beforeAll(async () => {
  try {
    up = (await fetch(`${RPC}/status`)).ok;
  } catch {
    up = false;
  }
  vi.stubEnv("NEXT_PUBLIC_RPC_URL", RPC);
});

describe.runIf(process.env.NOREN_TEST_RPC !== "off")("chain reads", () => {
  it("reads a page the hub knows", async (ctx) => {
    if (!up) return ctx.skip();
    const chain = await import("./chain");
    const page = await chain.getHubPage(TEST1);
    expect(page?.owner).toBe(TEST1);
    expect(page?.unit).toBe("matcha");
    expect(await chain.getHubPage("g1nobodyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx")).toBeNull();
  });

  it("reads Noren's own home realm", async (ctx) => {
    if (!up) return ctx.skip();
    const chain = await import("./chain");
    const f = await chain.getHomeFields("gno.land/r/nym-noren001/home");
    expect(f?.name).toBe("Noren 暖簾");
    expect(await chain.getHomeFields("gno.land/r/nym-nothere001/home")).toBeNull();
  });

  it("resolves a handle by address", async (ctx) => {
    if (!up) return ctx.skip();
    const chain = await import("./chain");
    const r = await chain.resolvePage(TEST1);
    expect(r?.address).toBe(TEST1);
    expect(r?.hub?.priceUgnot).toBe(1_000_000);
    expect(await chain.resolvePage("not a handle")).toBeNull();
    expect((await chain.getWholeStreet()).map((p) => p.owner)).toContain(TEST1);
  });
});
