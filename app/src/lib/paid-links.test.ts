import { describe, expect, it } from "vitest";

import { checkPaidLinkDraft, linkId } from "./paid-links";

describe("paid-link drafts", () => {
  it("makes hub-valid ids (a-z, 0-9, -, at most 24) that do not collide", () => {
    for (const label of ["Commission sheet 暖簾!", "", "   ", "A very very long label for a paid link"]) {
      const id = linkId(label, []);
      expect(id).toMatch(/^[a-z0-9-]{1,24}$/);
    }
    const taken = [linkId("x", [])];
    expect(taken).not.toContain(linkId("x", taken));
  });
  it("checks label, URL and price before anything is signed", () => {
    const ok = { label: "Sample pack", url: "https://example.com/pack.zip", price: "3" };
    expect(checkPaidLinkDraft(ok, 0)).toBeNull();
    expect(checkPaidLinkDraft({ ...ok, label: "" }, 0)).toMatch(/label/);
    expect(checkPaidLinkDraft({ ...ok, url: "javascript:alert(1)" }, 0)).toMatch(/http/);
    expect(checkPaidLinkDraft({ ...ok, price: "0.001" }, 0)).toMatch(/smallest/);
    expect(checkPaidLinkDraft(ok, 10)).toMatch(/at most 10/);
  });
});
