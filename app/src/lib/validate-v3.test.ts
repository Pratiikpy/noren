import { describe, expect, it } from "vitest";

import { checkAvatar, checkLine, checkUrl } from "./gno";
import { checkSocial } from "./social";

// The app refuses what noren/v3 refuses, before Adena opens: the same cases as
// gno/p/noren/v3/v3_test.gno and noren_test.gno.
describe("the app mirrors noren/v3", () => {
  it("refuses text that hides itself or flips its direction, and keeps joiners inside text", () => {
    for (const s of ["Hana‮!", "a⁦b", "zero​width", "word⁠joiner", "﻿bom", "‍Hana", "́Hana", "️Hana"]) {
      expect(checkLine(s, 40), JSON.stringify(s)).not.toBeNull();
    }
    for (const s of ["👩‍🎨 Hana", "می‌خواهم", "Café", "暖簾 Noren"]) {
      expect(checkLine(s, 40), JSON.stringify(s)).toBeNull();
    }
  });

  it("accepts plain public hosts only", () => {
    for (const u of ["https://example.com", "http://shop.example.com:8080/x", "https://youtube.com/@hana", "https://xn--n8jub.example/page"]) {
      expect(checkUrl(u), u).toBeNull();
    }
    for (const u of ["http://localhost:8080/x", "https://127.0.0.1/x", "https://10.0.0.1", "https://intranet/x", "https://exаmple.com", "https://example.com:99999", "https://example.com/‮gnp.exe", "https://exam​ple.com"]) {
      expect(checkUrl(u), u).not.toBeNull();
    }
  });

  it("keeps brand logos on the brand's own profiles", () => {
    for (const s of [
      { kind: "youtube", url: "https://www.youtube.com/redirect?q=https://evil.example" },
      { kind: "instagram", url: "https://l.instagram.com/?u=https%3A%2F%2Fevil.example" },
      { kind: "x", url: "https://x.com//evil.example" },
      { kind: "mastodon", url: "https://evil.example/login" },
      { kind: "mastodon", url: "https://mastodon.social/@hana/123" },
    ]) {
      expect(checkSocial(s), s.url).not.toBeNull();
    }
    for (const s of [
      { kind: "youtube", url: "https://youtube.com/@hana" },
      { kind: "github", url: "https://github.com/gnolang" },
      { kind: "mastodon", url: "https://mastodon.social/@hana" },
    ]) {
      expect(checkSocial(s), s.url).toBeNull();
    }
  });

  it("inspects SVG photos", () => {
    const svg = (s: string) => `data:image/svg+xml;base64,${btoa(s)}`;
    expect(checkAvatar(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>'))).toBeNull();
    for (const s of ["<svg><script>alert(1)</script></svg>", '<svg onload="x()"></svg>', '<svg><image href="https://tracker.example/p.png"/></svg>', "<svg><foreignObject><div/></foreignObject></svg>", "<p>not an svg</p>"]) {
      expect(checkAvatar(svg(s)), s).not.toBeNull();
    }
    expect(checkAvatar("data:image/svg+xml;base64,!!!")).not.toBeNull();
  });
});
