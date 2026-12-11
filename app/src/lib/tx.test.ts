import { describe, expect, it } from "vitest";

import { claimMessages, tip } from "./tx";

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";
const content = { name: "Hana", bio: "", avatar: "", theme: "sakura", links: "", social: "", layout: "", hidden: "" };
const settings = { unit: "matcha", priceUgnot: 1_000_000, thanks: "", listed: true };

describe("claimMessages", () => {
  it("registers a new name and deploys the home under it", () => {
    const m = claimMessages({ owner: OWNER, namespace: "nym-hanamori001", register: true, content, settings });
    expect(m.map((x) => x.type)).toEqual(["/vm.m_call", "/vm.m_addpkg", "/vm.m_call", "/vm.m_call"]);
    expect(m[0].value).toMatchObject({ pkg_path: "gno.land/r/sys/namereg/v0", func: "Register", args: ["nym-hanamori001"], send: "" });
    expect(m[1].type === "/vm.m_addpkg" && m[1].value.package.path).toBe("gno.land/r/nym-hanamori001/home");
    expect(m[2].value).toMatchObject({ func: "OpenPage", args: ["matcha", "1000000", "", "true"] });
    // The card other realms show, from the same content (hub v4).
    expect(m[3].value).toMatchObject({ pkg_path: "gno.land/r/nym-noren001/hub/v6", func: "SetCard", args: ["Hana", "", "", "sakura", ""] });
  });

  it("deploys under an owned name without registering again", () => {
    const m = claimMessages({ owner: OWNER, namespace: "nym-norenfan001", register: false, content, settings });
    expect(m.map((x) => x.type)).toEqual(["/vm.m_addpkg", "/vm.m_call", "/vm.m_call"]);
    expect(m[0].type === "/vm.m_addpkg" && m[0].value.package.path).toBe("gno.land/r/nym-norenfan001/home");
  });

  it("deploys under the address when no name is used", () => {
    const m = claimMessages({ owner: OWNER, namespace: OWNER, register: false, content, settings });
    expect(claimMessages({ owner: OWNER, namespace: OWNER, register: false, content, settings, withSettings: false }).map((x) => x.value).map((v) => ("func" in v ? v.func : "addpkg"))).toEqual(["addpkg", "SetCard"]);
    expect(m[0].type === "/vm.m_addpkg" && m[0].value.package.path).toBe(`gno.land/r/${OWNER}/home`);
  });

  it("refuses to register anything but a nym name", () => {
    expect(() => claimMessages({ owner: OWNER, namespace: OWNER, register: true, content, settings })).toThrow();
  });
});

describe("fees and sends", () => {
  it("attaches the tip as ugnot", () => {
    expect(tip(OWNER, "g1page", 2_500_000, "hi").value).toMatchObject({ send: "2500000ugnot", func: "Tip", args: ["g1page", "hi"] });
  });
});
