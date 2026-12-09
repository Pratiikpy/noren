import { describe, expect, it } from "vitest";

import { getHomeSource } from "./chain";
import { isCurrentTemplate } from "./home-source";

// Live onyx check, run with NOREN_ONYX=1. The home the app deployed on
// 2026-12-09 (tx 86c04f78…) imports hub/v0, so it must read as an older
// template, and must match the current template once that import is put
// back: the comparison ignores only the content block.
const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const NS = "nym-norenfan001";

describe.runIf(process.env.NOREN_ONYX === "1")("template detection on onyx", () => {
  it("tells an older template from the current one", async () => {
    const src = await getHomeSource(`gno.land/r/${NS}/home`);
    expect(src).toContain("noren:content-begin");
    expect(isCurrentTemplate(src, NS, OWNER)).toBe(false);
    expect(isCurrentTemplate(src.split("hub/v0").join("hub/v1"), NS, OWNER)).toBe(true);
  });
});
