import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { overLimit, resetLimits } from "./http";

describe("rate limits", () => {
  beforeEach(() => {
    resetLimits();
    process.env.NOREN_TRUSTED_PROXY_HOPS = "1";
  });
  afterEach(() => {
    delete process.env.NOREN_TRUSTED_PROXY_HOPS;
  });

  it("stops a flooding client without locking anyone else out", () => {
    let passed = 0;
    for (let i = 0; i < 2_000; i++) if (!overLimit("sign", "203.0.113.7")) passed++;
    expect(passed).toBe(30);
    expect(overLimit("sign", "198.51.100.9")).toBe(false);
  });

  it("keeps fans' unlocks open while signed actions are flooded", () => {
    for (let c = 0; c < 60; c++) for (let i = 0; i < 30; i++) overLimit("sign", `10.0.${c}.1`);
    expect(overLimit("sign", "198.51.100.9")).toBe(true);
    expect(overLimit("unlock", "198.51.100.9")).toBe(false);
  });

  it("trusts only the address our own proxy appended", () => {
    for (let i = 0; i < 30; i++) overLimit("read", "1.2.3.4, 203.0.113.7");
    // A client rewriting the first entry is still the same client to us.
    expect(overLimit("read", "9.9.9.9, 203.0.113.7")).toBe(true);
  });

  it("keys clients by a real address only, and an IPv6 client by its /64", async () => {
    const { clientOf } = await import("./http");
    expect(clientOf("203.0.113.9", 1)).toBe("203.0.113.9");
    expect(clientOf("anything-a-client-typed", 1)).toBeNull();
    expect(clientOf("2001:db8:1:2:aaaa:bbbb:cccc:dddd", 1)).toBe("2001:db8:1:2::/64");
    expect(clientOf("2001:db8:1:2::1", 1)).toBe(clientOf("2001:db8:1:2:ffff::9", 1));
    expect(clientOf("198.51.100.1, 203.0.113.9", 1)).toBe("203.0.113.9");
    expect(clientOf("203.0.113.9", 0)).toBeNull();
  });
});
