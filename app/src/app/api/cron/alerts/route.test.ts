import { afterEach, describe, expect, it, vi } from "vitest";

const tick = vi.fn(async () => {});
vi.mock("@/server/alerts-worker", () => ({ tick }));

import { GET } from "./route";

const call = (auth?: string) => GET(new Request("https://noren.test/api/cron/alerts", { headers: auth ? { authorization: auth } : {} }));

afterEach(() => {
  vi.unstubAllEnvs();
  tick.mockClear();
});

describe("scheduled alerts route", () => {
  it("is closed until CRON_SECRET is set", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer anything")).status).toBe(503);
    expect(tick).not.toHaveBeenCalled();
  });

  it("refuses a missing or wrong secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    vi.stubEnv("NOREN_UNLOCK_KEY", "x");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer wrong-value")).status).toBe(401);
    expect(tick).not.toHaveBeenCalled();
  });

  it("does nothing when alerts are off", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    vi.stubEnv("NOREN_ALERTS", "off");
    vi.stubEnv("NOREN_UNLOCK_KEY", "x");
    const r = await call("Bearer s3cret-value");
    expect(await r.json()).toMatchObject({ ran: false });
    expect(tick).not.toHaveBeenCalled();
  });

  it("runs one pass with the right secret", async () => {
    vi.stubEnv("CRON_SECRET", "s3cret-value");
    vi.stubEnv("NOREN_ALERTS", "");
    vi.stubEnv("NOREN_UNLOCK_KEY", "x");
    const r = await call("Bearer s3cret-value");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ran: true });
    expect(tick).toHaveBeenCalledTimes(1);
  });
});
