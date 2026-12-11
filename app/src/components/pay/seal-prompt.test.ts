import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SealPrompt } from "./Sheet";

// After a payment, the sheet says where the fan's seal shows only once the
// chain has said whether they have a page: a fan without one was told "The
// seal is on your page now" while the lookup ran (journey J11, 2026-12-11).
describe("the seal line after a payment", () => {
  const html = (state: Parameters<typeof SealPrompt>[0]["fanHasPage"]) => renderToStaticMarkup(createElement(SealPrompt, { fanHasPage: state }));

  it("says nothing about the fan's page while it is being checked", () => {
    expect(html("checking")).not.toMatch(/seal/i);
  });

  it("tells a fan with a page that the seal is on it", () => {
    expect(html("yes")).toContain("The seal is on your page now.");
  });

  it("tells a fan with no page that the seal is waiting, and how to open one", () => {
    const out = html("no");
    expect(out).toContain("Your seal is waiting.");
    expect(out).toContain('href="/make"');
    expect(out).not.toContain("on your page now");
  });

  it("claims neither when the lookup failed", () => {
    const out = html("unknown");
    expect(out).not.toContain("on your page now");
    expect(out).not.toContain("is waiting");
    expect(out).toContain('href="/make"');
  });
});
