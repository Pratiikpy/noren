import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { results, type TypedValue } from "./typed";
import {
  EMA_FIELDS, GOAL_FIELDS, PAGE_FIELDS, PAID_LINK_FIELDS, RECENT_FIELDS, STREET_FIELDS, TOTALS_FIELDS, WISH_FIELDS, toHubPage,
} from "./views";

const fixture = (name: string) =>
  JSON.parse(readFileSync(join(__dirname, "__fixtures__", name), "utf8")) as { results: TypedValue[] };

/** Field names of an exported Go struct, in order, read from the hub source. */
function goFields(src: string, typeName: string): string[] {
  const m = new RegExp(`type ${typeName} struct \\{([\\s\\S]*?)\\n\\}`).exec(src);
  if (!m) throw new Error(`no struct ${typeName}`);
  return m[1]
    .split("\n")
    .map((l) => l.replace(/\/\/.*/, "").trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/)[0]);
}

describe("hub views", () => {
  const src = readFileSync(join(__dirname, "..", "..", "..", "gno", "r", "hub", "v6", "reads.gno"), "utf8");

  it("field lists match the Go structs", () => {
    expect([...RECENT_FIELDS]).toEqual(goFields(src, "RecentView"));
    expect([...GOAL_FIELDS]).toEqual(goFields(src, "GoalView"));
    expect([...WISH_FIELDS]).toEqual(goFields(src, "WishView"));
    expect([...PAID_LINK_FIELDS]).toEqual(goFields(src, "PaidLinkView"));
    expect([...EMA_FIELDS]).toEqual(goFields(src, "EmaView"));
    expect([...PAGE_FIELDS]).toEqual(goFields(src, "PageView"));
    expect([...STREET_FIELDS]).toEqual(goFields(src, "StreetView"));
    expect([...TOTALS_FIELDS]).toEqual(goFields(src, "TotalsView"));
  });

  it("decodes a real GetPage response", () => {
    const [view, ok] = results(fixture("getpage.json"));
    expect(ok).toBe(true);
    const page = toHubPage(view);
    expect(page.owner).toBe("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5");
    expect(page.unit).toBe("matcha");
    expect(page.priceUgnot).toBe(1_000_000);
    expect(page.thanks).toBe("Thank you\\!");
    expect(page.listed).toBe(true);
    expect(page.reactions).toEqual([0, 0, 0, 0]);
    expect(page.recent).toEqual([]);
    expect(page.goal?.title).toBe("New tablet");
    expect(page.goal?.targetUgnot).toBe(5_000_000);
    expect(page.goal?.status).toBe("open");
    expect(page.goals).toBe(1);
  });

  it("reports a missing page", () => {
    const [, ok] = results(fixture("getpage-missing.json"));
    expect(ok).toBe(false);
  });

  it("decodes the home realm's Fields", () => {
    const [name, bio, avatar, theme, links] = results(fixture("fields.json"));
    expect(name).toBe("Noren 暖簾");
    expect(typeof bio).toBe("string");
    expect(avatar).toBe("");
    expect(theme).toBe("sakura");
    expect(links).toBe("Noren hub\thttps://gno.land/r/nym-noren001/hub/v0");
  });
});
