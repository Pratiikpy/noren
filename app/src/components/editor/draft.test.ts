import { describe, expect, it } from "vitest";

import { checklist, EXAMPLE_DRAFT, nymName, parseBulk, toContent, toSettings, validate } from "./draft";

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
    const { links, skipped } = parseBulk("My shop - https://shop.example\nhttps://www.youtube.com/@me\nInstagram https://instagram.com/me\nZine: zine.example/latest\nnot a link\n");
    expect(links).toEqual([
      { label: "My shop", url: "https://shop.example" },
      { label: "YouTube", url: "https://www.youtube.com/@me" },
      { label: "Instagram", url: "https://instagram.com/me" },
      { label: "Zine", url: "https://zine.example/latest" },
    ]);
    expect(skipped).toBe(1);
  });
});

describe("setup checklist (F7)", () => {
  it("counts what the page has, not what was opened", () => {
    const blank = { ...EXAMPLE_DRAFT, avatar: "", bio: "", links: [] };
    const none = checklist(blank, { nameReady: false, onHub: false, hasGoalOrWishes: false });
    expect(none.filter((i) => i.done)).toHaveLength(0);
    expect(none).toHaveLength(6);
    const some = checklist({ ...blank, bio: "Illustrator" }, { nameReady: true, onHub: false, hasGoalOrWishes: false });
    expect(some.filter((i) => i.done).map((i) => i.key)).toEqual(["name", "bio"]);
    const all = checklist({ ...EXAMPLE_DRAFT, avatar: "ipfs://bafy" }, { nameReady: true, onHub: true, hasGoalOrWishes: true });
    expect(all.every((i) => i.done)).toBe(true);
  });
  it("does not count whitespace as content", () => {
    const c = checklist({ ...EXAMPLE_DRAFT, avatar: "  ", bio: "   " }, { nameReady: true, onHub: true, hasGoalOrWishes: false });
    expect(c.find((i) => i.key === "photo")?.done).toBe(false);
    expect(c.find((i) => i.key === "bio")?.done).toBe(false);
  });
});
