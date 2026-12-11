import { describe, expect, it } from "vitest";

import { md } from "./text";

const bs = String.fromCharCode(92); // one backslash, written out to avoid escaping mistakes

describe("md", () => {
  it("reverses InlineText escapes", () => {
    expect(md(`Thank you${bs}!`)).toBe("Thank you!");
    expect(md(`New ${bs}*tablet${bs}*`)).toBe("New *tablet*");
    expect(md(`${bs}<gno${bs}-button href="/r/evil"${bs}>`)).toBe('<gno-button href="/r/evil">');
    expect(md(`a ${bs}${bs} b`)).toBe(`a ${bs} b`);
  });

  it("removes the escape noren/v2 adds before a dollar sign", () => {
    expect(md(`Only ${bs}$5 today`)).toBe("Only $5 today");
  });
  it("leaves other backslashes and text alone", () => {
    expect(md("a | b = c")).toBe("a | b = c");
    expect(md(`${bs}z`)).toBe(`${bs}z`);
  });
});
