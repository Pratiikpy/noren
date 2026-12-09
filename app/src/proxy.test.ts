import { describe, expect, it } from "vitest";

import { isPageHandle } from "./proxy";

describe("isPageHandle (gno.land's r/sys/users name rule, or an address)", () => {
  it("accepts names and addresses gno.land can have", () => {
    for (const h of ["nym-hanamori001", "manfred", "a", "x_y-z9", "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"]) {
      expect(isPageHandle(h), h).toBe(true);
    }
  });
  it("refuses what gno.land refuses", () => {
    for (const h of ["", "HELLO", "1abc", "bad--name", "-x", "x_", "暖簾", "a".repeat(65), "g1short"]) {
      expect(isPageHandle(h), h).toBe(h === "g1short");
    }
  });
});
