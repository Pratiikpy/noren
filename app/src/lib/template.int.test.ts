import { describe, expect, it } from "vitest";

import { getHomeSource } from "./chain";
import { isCurrentTemplate } from "./home-source";

// Live onyx check, run with NOREN_ONYX=1.
//   - nym-norenfan001 was moved through the editor onto the current template
//     (page/v0), so it must read as current.
//   - nym-noren001/measurefull holds the earlier template that carried its
//     own logic (deployed 2026-12-09 to measure its storage, ADR-19), so it
//     must read as older.
describe.runIf(process.env.NOREN_ONYX === "1")("template detection on onyx", () => {
  it("knows a current page from an older one", async () => {
    const current = await getHomeSource("gno.land/r/nym-norenfan001/home");
    expect(current).toContain("page.New(owner, homePath,");
    expect(isCurrentTemplate(current, "nym-norenfan001", "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey")).toBe(true);
    const older = await getHomeSource("gno.land/r/nym-noren001/measurefull");
    expect(older).toContain("noren:content-begin");
    expect(isCurrentTemplate(older, "nym-noren001", "g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d")).toBe(false);
  });
});
