import { describe, expect, it } from "vitest";

import { getHubPage, getHubTotals, getWholeStreet } from "./chain";

// Live onyx check, run with NOREN_ONYX=1: the hub's totals, summed on chain,
// agree with the pages read one by one.
describe.runIf(process.env.NOREN_ONYX === "1")("hub totals on onyx", () => {
  it("sums every page the hub holds", async () => {
    const t = await getHubTotals();
    expect(t.pages).toBeGreaterThanOrEqual(3);
    const listed = await getWholeStreet();
    const pages = await Promise.all(listed.map((p) => getHubPage(p.owner)));
    const tippedListed = pages.reduce((s, p) => s + (p?.tippedUgnot ?? 0), 0);
    expect(t.tippedUgnot).toBeGreaterThanOrEqual(tippedListed);
    expect(t.supports).toBeGreaterThanOrEqual(pages.reduce((s, p) => s + (p?.supporters ?? 0), 0));
    expect(Number.isInteger(t.pledgedUgnot) && Number.isInteger(t.wishes)).toBe(true);
  });
});
