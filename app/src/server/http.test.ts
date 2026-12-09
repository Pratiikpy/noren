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
});
