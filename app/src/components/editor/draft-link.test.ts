import { describe, expect, it } from "vitest";

import { isMobileUA } from "@/lib/device";

import { EXAMPLE_DRAFT, validate, type Draft } from "./draft";
import { draftLink, readDraftLink, withoutDraft } from "./draft-link";

const ORIGIN = "https://noren.example";
const fragment = (link: string) => link.slice(link.indexOf("#"));
const raw = (value: unknown) => "#draft=" + Buffer.from(JSON.stringify(value)).toString("base64url");

describe("a draft sent from a phone to a computer (UXC-8)", () => {
  it("comes back exactly as it was sent, with every kind of text", () => {
    const draft: Draft = {
      ...EXAMPLE_DRAFT,
      name: "花 Hana 👩‍🎨",
      links: [{ label: "Shop", url: "https://shop.example", group: "Things I make", archived: true }, { label: "Zine", url: "https://zine.example" }],
      social: [{ kind: "github", url: "https://github.com/gnolang" }],
      hidden: ["goal", "ema"],
      layout: "cards",
      nymStem: "hana",
    };
    const link = draftLink(ORIGIN, draft);
    expect(link.startsWith(`${ORIGIN}/make#draft=`)).toBe(true);
    expect(readDraftLink(fragment(link))).toEqual(draft);
  });

  it("stays a short enough link for a full page", () => {
    const links = Array.from({ length: 20 }, (_, i) => ({ label: `Link number ${i} with a long label`, url: `https://example.com/a/fairly/long/path/${i}` }));
    const link = draftLink(ORIGIN, { ...EXAMPLE_DRAFT, links });
    expect(link.length).toBeLessThan(8_000);
    expect(readDraftLink(fragment(link))?.links).toHaveLength(20);
  });

  it("reads nothing from a fragment that is not a draft, or is broken", () => {
    for (const f of ["", "#", "#top", "#draft=", "#draft=!!!", "#draft=" + "a".repeat(40_000), raw({ v: 2, d: EXAMPLE_DRAFT }), raw([1, 2]), raw("text")]) {
      expect(readDraftLink(f), f.slice(0, 30)).toBeNull();
    }
  });

  it("reads each field with its type, and drops what a hostile link adds", () => {
    const d = readDraftLink(raw({
      v: 1,
      d: {
        name: 42, bio: "x".repeat(10_000), theme: "<script>", unit: "gold", layout: "evil",
        links: [{ label: "ok", url: "https://ok.example", extra: "dropped" }, "junk", { label: 1, url: 2 }, null],
        social: [{ kind: "github" }, { kind: "x", url: "https://x.com/a" }],
        hidden: ["goal", "goal", "nonsense", 3], listed: "yes", useAddress: "true", price: { n: 1 },
        __proto__: { polluted: true },
      },
    }));
    expect(d).not.toBeNull();
    expect(d!.name).toBe("");
    expect(d!.bio.length).toBe(4_000);
    expect(d!.theme).toBe("sakura");
    expect(d!.unit).toBe("matcha");
    expect(d!.layout).toBe("stack");
    expect(d!.links).toEqual([{ label: "ok", url: "https://ok.example" }]);
    expect(d!.social).toEqual([{ kind: "x", url: "https://x.com/a" }]);
    expect(d!.hidden).toEqual(["goal"]);
    expect(d!.listed).toBe(true);
    expect(d!.useAddress).toBe(false);
    expect(d!.price).toBe("");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    // A restored draft still goes through the editor's checks before publish.
    expect(validate(d!, false).name).toBeTruthy();
  });

  it("leaves the address clean once the draft is used or discarded", () => {
    expect(withoutDraft(`${ORIGIN}/make#draft=abc`)).toBe(`${ORIGIN}/make`);
    expect(withoutDraft(`${ORIGIN}/make?x=1`)).toBe(`${ORIGIN}/make?x=1`);
  });
});

describe("telling a phone from a computer", () => {
  it("knows phones and tablets, including an iPad asking for the desktop site", () => {
    expect(isMobileUA("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148", 5)).toBe(true);
    expect(isMobileUA("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", 5)).toBe(true);
    expect(isMobileUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.1 Safari/605.1.15", 5)).toBe(true);
  });

  it("leaves computers alone", () => {
    expect(isMobileUA("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", 0)).toBe(false);
    expect(isMobileUA("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", 0)).toBe(false);
    expect(isMobileUA("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0", 0)).toBe(false);
  });
});
