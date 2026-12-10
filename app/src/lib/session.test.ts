import { describe, expect, it } from "vitest";

import * as tm2 from "@gnolang/tm2-js-client";
import { PubKeySecp256k1, SessionExpiredError, SessionNotAllowedError, SessionNotFoundError, TM2Error } from "@gnolang/tm2-js-client";

import { allowPathFor, budgetOf, classify, createSessionMessage, revokeSessionMessage, SESSION_SPEND_UGNOT, sessionKeyValue } from "./session";

const OWNER = "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey";

describe("quick-edit sessions (ADR-10)", () => {
  it("allows exactly the owner's home realm", () => {
    expect(allowPathFor("gno.land/r/nym-norenfan001/home")).toBe("vm/exec:gno.land/r/nym-norenfan001/home");
    expect(() => allowPathFor("gno.land/r/nym-noren001/hub/v3")).toThrow();
    expect(() => allowPathFor("gno.land/r/nym-x/home/../hub")).toThrow();
    expect(() => allowPathFor("*")).toThrow();
  });

  it("creates a session that can only pay fees and storage, for a day at a time", () => {
    const m = createSessionMessage(OWNER, "AmOQ", "gno.land/r/nym-norenfan001/home", 1_800_000_000);
    expect(m.type).toBe("/auth.m_create_session");
    if (m.type !== "/auth.m_create_session") return;
    expect(m.value.allow_paths).toEqual(["vm/exec:gno.land/r/nym-norenfan001/home"]);
    expect(m.value.spend_limit).toBe(`${SESSION_SPEND_UGNOT}ugnot`);
    expect(SESSION_SPEND_UGNOT).toBe(500_000);
    expect(m.value.spend_period).toBe("86400");
    expect(m.value.expires_at).toBe("1800000000");
    expect(m.value.session_key.type_url).toBe("/tm.PubKeySecp256k1");
  });

  it("wraps the key in a PubKeySecp256k1 message, not raw bytes (field 1, length 33)", () => {
    const raw = new Uint8Array(33).fill(7);
    raw[0] = 2;
    const bytes = Uint8Array.from(atob(sessionKeyValue(raw)), (c) => c.charCodeAt(0));
    expect([bytes[0], bytes[1]]).toEqual([0x0a, 33]);
    expect(PubKeySecp256k1.decode(bytes).key).toEqual(raw);
    expect(() => sessionKeyValue(new Uint8Array(32))).toThrow();
  });

  it("revokes by the same key", () => {
    const m = revokeSessionMessage(OWNER, "AmOQ");
    expect(m).toEqual({ type: "/auth.m_revoke_session", value: { creator: OWNER, session_key: { type_url: "/tm.PubKeySecp256k1", value: "AmOQ" } } });
  });

  it("counts the budget the way the chain does, resetting after the period", () => {
    const s = { spend_limit: "500000ugnot", spend_used: "324700ugnot", spend_reset: 1_000, spend_period: 86_400 };
    expect(budgetOf(s, 2_000)).toEqual({ spent: 324_700, left: 175_300, resetsAt: 87_400 });
    expect(budgetOf(s, 87_400)).toEqual({ spent: 0, left: 500_000, resetsAt: 87_400 + 86_400 });
    expect(budgetOf({ spend_limit: "", spend_used: "", spend_reset: 0, spend_period: 0 }, 5).left).toBe(0);
  });

  it("sorts chain errors by type and the chain's log, not by class names (they are minified in production)", () => {
    expect(classify(new SessionNotAllowedError("session spend limit would be exceeded: attempted=900ugnot"), tm2).kind).toBe("budget");
    expect(classify(new SessionNotAllowedError("msg vm/exec:gno.land/r/x/hub not permitted by session AllowPaths"), tm2).kind).toBe("gone");
    expect(classify(new SessionExpiredError("session expired"), tm2).kind).toBe("gone");
    expect(classify(new SessionNotFoundError(), tm2).kind).toBe("gone");
    const panic = classify(new TM2Error("internal error", "VM call panic: only the page owner can edit this page\nstack..."), tm2);
    expect(panic.kind).toBe("failed");
    expect(panic.message).toBe("only the page owner can edit this page");
    expect(classify(new TypeError("fetch failed"), tm2).kind).toBe("failed");
  });
});
