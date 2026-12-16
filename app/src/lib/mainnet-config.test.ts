// The app configured for mainnet (gnoland-1): new pages import mainnet's hub,
// and that hub is read with the rules of the testnet hub it was made from.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MAINNET_HUB = "gno.land/r/nym-noren001/hub/v1";
const OWNER = "g1hw5gmgnzlrzm0ddpp3gqw9m3gvetyzqa4hvl0f";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_CHAIN_ID", "gnoland-1");
  vi.stubEnv("NEXT_PUBLIC_HUB_PATH", MAINNET_HUB);
  vi.stubEnv("NEXT_PUBLIC_HUB_GENERATION", "6");
  vi.stubEnv("NEXT_PUBLIC_PREVIOUS_HUB_PATHS", "");
});
afterEach(() => vi.unstubAllEnvs());

const content = { name: "Hana", bio: "", avatar: "", theme: "sakura", links: "", social: "", layout: "", hidden: "" };

describe("the app on mainnet", () => {
  it("writes new pages that import mainnet's hub, not the testnet one", async () => {
    const { homeFiles } = await import("./home-source");
    const source = homeFiles("nym-hanamori001", OWNER, content).files[1].body;
    expect(source).toContain(`"${MAINNET_HUB}"`);
    expect(source).not.toMatch(/nym-noren001\/hub\/v[02-9]"/);
  });

  it("reads mainnet's hub/v1 with hub/v6 rules, and other hubs by their path", async () => {
    const { hubVersion } = await import("./activity");
    expect(hubVersion(MAINNET_HUB)).toBe(6);
    expect(hubVersion("gno.land/r/nym-noren001/hub/v4")).toBe(4);
  });

  it("has no earlier hubs to read", async () => {
    const { config } = await import("./config");
    expect(config.previousHubPaths).toEqual([]);
  });
});

describe("the app on testnet (defaults)", () => {
  it("keeps the testnet hub and reads its generation from the path", async () => {
    vi.unstubAllEnvs();
    vi.resetModules();
    const { config } = await import("./config");
    const { hubVersion } = await import("./activity");
    const { homeFiles } = await import("./home-source");
    expect(config.hubPath).toBe("gno.land/r/nym-noren001/hub/v6");
    expect(hubVersion(config.hubPath)).toBe(6);
    expect(homeFiles("nym-hanamori001", OWNER, content).files[1].body).toContain('"gno.land/r/nym-noren001/hub/v6"');
  });
});
