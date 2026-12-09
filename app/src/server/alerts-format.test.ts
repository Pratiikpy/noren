import { describe, expect, it } from "vitest";

import type { Activity } from "@/lib/activity";

import { alertFor, escapeDiscord, reminderFor } from "./alerts-format";

const base: Activity = { kind: "tip", fan: "g1x", ugnot: 1_000_000, height: 1, time: 1, hash: "h", event: 0, message: "" };
const ctx = { who: "@alice", pageUrl: "https://gno.land/u/hana", unit: "matcha" };

describe("alert messages", () => {
  it("says who tipped, how much and what they wrote", () => {
    const t = alertFor({ ...base, message: "Loved the zine!" }, ctx)!;
    expect(t.plain).toBe("🍵 @alice sent you 1 GNOT on Noren\n“Loved the zine!”\nhttps://gno.land/u/hana");
  });

  it("reports goal progress and a reached goal", () => {
    const g = { title: "Tablet", raisedUgnot: 50_000_000, targetUgnot: 50_000_000, reached: true };
    const t = alertFor({ ...base, kind: "pledge", ugnot: 5_000_000, goal: 1 }, { ...ctx, goal: g })!;
    expect(t.plain).toContain("🎯 @alice pledged 5 GNOT to “Tablet”");
    expect(t.plain).toContain("🎉 Your goal is reached (100% of 50 GNOT)");
  });

  it("stops fans from pinging a Discord channel or dressing up links", () => {
    const t = alertFor({ ...base, kind: "ema", message: "@everyone [free](https://evil.example) **now**" }, ctx)!;
    expect(t.discord).not.toContain("@everyone");
    expect(t.discord).toContain(String.raw`\[free\]\(https:` + "\u200b" + String.raw`//evil.example\)`);
    expect(t.discord).toContain(String.raw`\*\*now\*\*`);
    expect(t.plain).toContain("@everyone"); // Telegram is sent as plain text, nothing renders
  });

  it("can't be undone by replacement patterns in the fan's text", () => {
    const t = alertFor({ ...base, message: "[claim](https://evil.example) **x** $& $1" }, ctx)!;
    expect(t.discord).not.toContain("[claim](");
    const fanLine = t.discord.split("\n")[1];
    expect(fanLine).not.toContain("https://");
    expect(t.discord).toContain(String.raw`\[claim\]`);
    expect(t.discord).toContain("$& $1");
  });

  it("escapes angle brackets, so <@id> and <url> render as text", () => {
    expect(escapeDiscord("<@123> <https://x.example>")).toBe(String.raw`\<@` + "​" + String.raw`123\> \<https:` + "​" + String.raw`//x.example\>`);
  });

  it("breaks fans' links in the Telegram copy too", () => {
    const t = alertFor({ ...base, message: "go to https://evil.example or www.evil.example" }, ctx)!;
    expect(t.plain).toContain("https:​//evil.example");
    expect(t.plain).toContain("www​.evil.example");
    expect(t.plain.split("\n")[2]).toBe("https://gno.land/u/hana"); // our own link stays whole
  });

  it("clips long messages", () => {
    const t = alertFor({ ...base, message: "x".repeat(500) }, ctx)!;
    expect(t.plain.split("\n")[1].length).toBeLessThanOrEqual(202);
  });

  it("escapes every Discord control character", () => {
    expect(escapeDiscord("a_b*c~d`e|f>g#h-i")).toBe(String.raw`a\_b\*c\~d\`e\|f\>g\#h\-i`);
  });

  it("writes the goal reminder", () => {
    expect(reminderFor("Tablet", 48, 31_000_000, 50_000_000, "u").plain).toContain("About 48 hours left on “Tablet”: 62% of 50 GNOT");
  });
});
