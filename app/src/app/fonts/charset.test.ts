import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// The site's Japanese font subsets (scripts/subset-fonts.py) carry only the
// kanji the interface uses. This fails when new interface text adds a kanji
// the subsets don't have: run the script again.
const SRC = join(__dirname, "..", "..");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "__fixtures__" ? [] : files(p);
    return /\.(ts|tsx|css)$/.test(f) ? [p] : [];
  });
}

const isKanji = (ch: string) => {
  const cp = ch.codePointAt(0) ?? 0;
  return (cp >= 0x3400 && cp <= 0x9fff) || (cp >= 0xf900 && cp <= 0xfaff);
};

describe("Japanese font subsets", () => {
  it("cover every kanji in the interface", () => {
    const have = new Set(readFileSync(join(__dirname, "charset.txt"), "utf8").trim());
    const used = new Set(files(SRC).flatMap((f) => [...readFileSync(f, "utf8")].filter(isKanji)));
    const missing = [...used].filter((ch) => !have.has(ch));
    expect(missing, "run: python scripts/subset-fonts.py").toEqual([]);
  });
});
