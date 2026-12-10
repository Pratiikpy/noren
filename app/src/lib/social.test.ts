import { describe, expect, it } from "vitest";

import { decodeLinks, encodeLinks, groupLinks, type Link } from "./gno";
import { checkSocial, checkSocials, decodeSocials, encodeSocials, guessKind, layoutOf, LAYOUTS, SOCIAL_KINDS } from "./social";

describe("links with groups and archive (noren/v1)", () => {
  const links: Link[] = [
    { label: "Shop", url: "https://example.com/shop" },
    { label: "Zine", url: "https://example.com/zine", group: "Read" },
    { label: "Old", url: "https://example.com/old", archived: true },
    { label: "Blog", url: "https://example.com/blog", group: "Read", archived: true },
  ];

  it("keeps the v0 form for a plain link and round-trips the rest", () => {
    const enc = encodeLinks(links);
    expect(enc.split("\n")).toEqual([
      "Shop\thttps://example.com/shop",
      "Zine\thttps://example.com/zine\tRead\t",
      "Old\thttps://example.com/old\t\tarchived",
      "Blog\thttps://example.com/blog\tRead\tarchived",
    ]);
    expect(decodeLinks(enc)).toEqual(links);
  });

  it("reads pages stored before groups existed", () => {
    expect(decodeLinks("Shop\thttps://example.com")).toEqual([{ label: "Shop", url: "https://example.com" }]);
  });

  it("groups visible links: ungrouped first, then groups in order of appearance", () => {
    const g = groupLinks([
      { label: "A", url: "https://a.example", group: "Music" },
      { label: "B", url: "https://b.example" },
      { label: "C", url: "https://c.example", group: "Art" },
      { label: "D", url: "https://d.example", group: "Music" },
      { label: "E", url: "https://e.example", archived: true },
    ]);
    expect(g.map((x) => `${x.name}:${x.links.length}`)).toEqual([":1", "Music:2", "Art:1"]);
  });
});

describe("social links", () => {
  it("mirrors the realm's kinds, with Website last", () => {
    expect(SOCIAL_KINDS.map((k) => k.key)).toEqual([
      "x", "github", "youtube", "instagram", "tiktok", "telegram", "discord", "bluesky", "farcaster", "twitch", "mastodon", "website",
    ]);
  });

  it("accepts a profile on the kind's own site, and subdomains of it", () => {
    expect(checkSocial({ kind: "github", url: "https://github.com/hana" })).toBeNull();
    expect(checkSocial({ kind: "youtube", url: "https://www.youtube.com/@hana" })).toBeNull();
    expect(checkSocial({ kind: "mastodon", url: "https://mastodon.social/@hana" })).toBeNull();
  });

  it("refuses a logo that would lead somewhere else", () => {
    expect(checkSocial({ kind: "github", url: "https://evil.example/github.com" })).toMatch(/github\.com/);
    expect(checkSocial({ kind: "github", url: "https://notgithub.com/x" })).not.toBeNull();
    expect(checkSocial({ kind: "github", url: "https://github.com@evil.example" })).not.toBeNull();
    expect(checkSocial({ kind: "myspace", url: "https://myspace.com" })).not.toBeNull();
    expect(checkSocial({ kind: "website", url: "javascript:alert(1)" })).not.toBeNull();
  });

  it("limits the list and refuses duplicates", () => {
    const one = { kind: "website", url: "https://hana.example" };
    expect(checkSocials([one, one])).toMatch(/twice/);
    expect(checkSocials(Array.from({ length: 9 }, (_, i) => ({ kind: "website", url: `https://h${i}.example` })))).toMatch(/at most 8/);
    expect(decodeSocials(encodeSocials([one]))).toEqual([one]);
  });

  it("guesses the kind from a pasted address", () => {
    expect(guessKind("https://x.com/hana")).toBe("x");
    expect(guessKind("https://twitter.com/hana")).toBe("x");
    expect(guessKind("https://t.me/hana")).toBe("telegram");
    expect(guessKind("https://hachyderm.io/@hana")).toBe("mastodon");
    expect(guessKind("https://hana.example")).toBe("website");
  });
});

describe("layouts", () => {
  it("has the realm's five layouts and falls back to stack", () => {
    expect(LAYOUTS.map((l) => l.key)).toEqual(["stack", "cards", "grid", "split", "minimal"]);
    expect(layoutOf("")).toBe("stack");
    expect(layoutOf("tiles")).toBe("stack");
    expect(layoutOf("split")).toBe("split");
  });
});
