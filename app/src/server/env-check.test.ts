import { describe, expect, it } from "vitest";

import { productionProblems } from "./env-check";

const good = { NOREN_SITE_ORIGIN: "https://noren.example", NOREN_TRUSTED_PROXY_HOPS: "1", NOREN_UNLOCK_KEY: Buffer.from(Array.from({ length: 32 }, (_, i) => (i * 41 + 5) % 256)).toString("base64") };

describe("production settings", () => {
  it("accepts a complete configuration", () => {
    expect(productionProblems(good)).toEqual([]);
  });

  it("refuses the empty values a copied .env.example holds", () => {
    const p = productionProblems({ NOREN_SITE_ORIGIN: "", NOREN_TRUSTED_PROXY_HOPS: "0", NOREN_UNLOCK_KEY: "" });
    expect(p).toHaveLength(2);
    expect(p[0]).toMatch(/NOREN_SITE_ORIGIN/);
    expect(p[1]).toMatch(/NOREN_TRUSTED_PROXY_HOPS/);
  });

  it("wants a bare https origin", () => {
    for (const site of ["http://noren.example", "https://noren.example/", "https://noren.example/app", "noren.example"]) {
      expect(productionProblems({ ...good, NOREN_SITE_ORIGIN: site })[0]).toMatch(/NOREN_SITE_ORIGIN/);
    }
  });

  it("refuses a sealing key that is short or not random", () => {
    for (const k of ["c2hvcnQ=", Buffer.alloc(32, 7).toString("base64")]) {
      expect(productionProblems({ ...good, NOREN_UNLOCK_KEY: k })[0]).toMatch(/NOREN_UNLOCK_KEY must be 32 random bytes/);
    }
  });
});
