import { describe, expect, it } from "vitest";

import { EXAMPLE_DRAFT, nymName, parseBulk, toContent, toSettings, validate } from "./draft";

describe("draft", () => {
  it("accepts the example once a name is chosen", () => {
    expect(validate({ ...EXAMPLE_DRAFT, nymStem: "hanamori" }, false)).toEqual({});
    expect(nymName({ ...EXAMPLE_DRAFT, nymStem: "hanamori" })).toBe("nym-hanamori001");
  });

  it("enforces the realm rules", () => {
    const bad = validate(
      { ...EXAMPLE_DRAFT, name: "", price: "0.001", nymStem: "gnome", links: [{ label: "x", url: "javascript:alert(1)" }] },
      false,
    );
    expect(bad.name).toBeTruthy();
    expect(bad.price).toBeTruthy();
    expect(bad.nym).toMatch(/gno/);
    expect(bad.links).toMatch(/https/);
  });

  it("skips the name check when the address is used or a name is already owned", () => {
    expect(validate({ ...EXAMPLE_DRAFT, useAddress: true }, false).nym).toBeUndefined();
    expect(validate(EXAMPLE_DRAFT, true).nym).toBeUndefined();
  });

  it("maps to chain values", () => {
    expect(toSettings(EXAMPLE_DRAFT)).toEqual({ unit: "matcha", priceUgnot: 1_000_000, thanks: EXAMPLE_DRAFT.thanks, listed: true });
    expect(toContent(EXAMPLE_DRAFT).links).toBe("Sticker shop · gnome pack vol.2\thttps://example.com/shop\nSpeedpaints on YouTube\thttps://youtube.com");
  });

  it("imports pasted links", () => {
    const { links, skipped } = parseBulk("My shop - https://shop.example\nhttps://www.youtube.com/@me\nnot a link\n");
    expect(links).toEqual([
      { label: "My shop", url: "https://shop.example" },
      { label: "youtube.com", url: "https://www.youtube.com/@me" },
    ]);
    expect(skipped).toBe(1);
  });
});
