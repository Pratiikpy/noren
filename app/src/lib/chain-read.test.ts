import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { chainRead, ChainTimeout, isTransient, provider } from "./chain";

// chainRead wraps every chain read: a deadline, a hedge when slow, and retries
// on gateway errors. The calls here never touch the network.
describe("chain reads", () => {
  // The client library loads once, in real time, before the clock is faked.
  beforeAll(async () => {
    await provider();
  });
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries a gateway error and returns the answer", async () => {
    let n = 0;
    const p = chainRead(async () => {
      if (++n < 3) throw new Error("Bad status on response: 502");
      return "ok";
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(p).resolves.toBe("ok");
    expect(n).toBe(3);
  });

  it("sends a slow read again and takes the first answer", async () => {
    let n = 0;
    const p = chainRead(() => (++n === 1 ? new Promise<string>(() => undefined) : Promise.resolve("second")));
    await vi.advanceTimersByTimeAsync(1_600);
    await expect(p).resolves.toBe("second");
    expect(n).toBe(2);
  });

  it("gives up on a node that never answers, in bounded time, with a timeout error", async () => {
    let n = 0;
    const p = chainRead(() => {
      n++;
      return new Promise<string>(() => undefined);
    });
    const failed = expect(p).rejects.toBeInstanceOf(ChainTimeout);
    await vi.advanceTimersByTimeAsync(12_000);
    await failed;
    // Two attempts, each hedged once: never an unbounded pile of requests.
    expect(n).toBe(4);
  });

  it("does not retry an answer the chain actually gave", async () => {
    let n = 0;
    const p = chainRead(async () => {
      n++;
      throw new Error("invalid package path");
    });
    const failed = expect(p).rejects.toThrow("invalid package path");
    await vi.advanceTimersByTimeAsync(2_000);
    await failed;
    // The slow-read hedge never fires for an error that came back at once.
    expect(n).toBe(1);
  });

  it("tells gateway trouble from real answers", () => {
    expect(isTransient(new Error("Bad status on response: 502"))).toBe(true);
    expect(isTransient(new ChainTimeout())).toBe(true);
    expect(isTransient(new Error("fetch failed"))).toBe(true);
    expect(isTransient(new Error("name pg not declared"))).toBe(false);
    expect(isTransient(new Error("Bad status on response: 404"))).toBe(false);
  });
});
