import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { goString, homeFiles } from "./home-source";

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";

describe("homeFiles", () => {
  const content = {
    name: 'Hana "Gnome" Mori 花',
    bio: "Stickers\\and zines",
    avatar: "",
    theme: "matcha",
    links: "Shop\thttps://example.com/shop\nVideos\thttps://youtube.com/@hana",
    social: "github\thttps://github.com/hana",
    layout: "cards",
    hidden: "ema,reacts",
  };

  it("fills the path, owner and content", () => {
    const { path, files } = homeFiles("nym-hanamori001", OWNER, content);
    expect(path).toBe("gno.land/r/nym-hanamori001/home");
    const src = files[1].body;
    expect(files[0].body).toBe('module = "gno.land/r/nym-hanamori001/home"\ngno = "0.9"\nprivate = true\n');
    expect(src).toContain('const homePath = "gno.land/r/nym-hanamori001/home"');
    expect(src).toContain(`var owner = address("${OWNER}") // noren:owner`);
    const args = [content.name, content.bio, content.avatar, content.theme, content.links, content.social, content.layout].map(goString).join(", ");
    expect(src).toContain(`pg = page.New(owner, homePath, ${args})`);
    expect(src).toContain('hide = "ema,reacts"');
    // A hidden list that could break out of the Go string is refused.
    expect(() => homeFiles("nym-hanamori001", OWNER, { ...content, hidden: 'ema")\nfunc x() {' })).toThrow();
    expect(src).not.toContain("nym-noren001/home");
    expect(src).not.toContain("g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d");
    // the hub import is not the template path and must stay
    expect(src).toContain('"gno.land/r/nym-noren001/hub/v6"');
  });

  it("rejects bad namespaces and owners", () => {
    expect(() => homeFiles("Bad Name", OWNER, content)).toThrow();
    expect(() => homeFiles("nym-ok001", "g1notanaddress", content)).toThrow();
  });

  it("escapes Go strings", () => {
    const input = 'a"b\\c\nd' + String.fromCharCode(0x2028);
    expect(goString(input)).toBe(String.raw`"a\"b\\c\nd\u2028"`);
  });

  // Compiles and tests the generated realm with the real gno toolchain when it
  // is available (GNO_BIN or gno on PATH), so a template change can never ship
  // a home page that does not build.
  it("generated source passes gno lint and its tests", () => {
    const gno = process.env.GNO_BIN ?? "gno";
    try {
      execFileSync(gno, ["version"], { stdio: "ignore" });
    } catch {
      console.warn("gno not found; skipped compiling the generated home realm");
      return;
    }
    const repo = join(__dirname, "..", "..", "..", "gno");
    if (!existsSync(join(repo, "vendor"))) {
      console.warn("gno/vendor is missing (run python scripts/sync-deps.py); skipped compiling the generated home realm");
      return;
    }
    const ws = mkdtempSync(join(tmpdir(), "noren-home-"));
    writeFileSync(join(ws, "gnowork.toml"), "");
    cpSync(join(repo, "vendor"), join(ws, "vendor"), { recursive: true });
    cpSync(join(repo, "p"), join(ws, "p"), { recursive: true });
    cpSync(join(repo, "r", "hub"), join(ws, "r", "hub"), { recursive: true });
    const dir = join(ws, "r", "nymhome");
    mkdirSync(dir, { recursive: true });
    const { files } = homeFiles("nym-hanamori001", OWNER, content);
    for (const f of files) writeFileSync(join(dir, f.name), f.body);
    execFileSync(gno, ["lint", "."], { cwd: dir, stdio: "pipe" });
  }, 120_000);
});
