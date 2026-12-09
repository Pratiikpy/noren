import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { newSalt, open, parseKey, seal, secretHash } from "./linkcrypto";
import { verifyProof } from "./proof";

// A genuine Adena 1.23.1 SignArbitrary result from the throwaway test wallet
// g15xvy…f8ey on onyx (TEST-PLAN T-9).
const genuine = JSON.parse(readFileSync(join(__dirname, "__fixtures__", "adena-signarbitrary.json"), "utf8"));
const clone = () => JSON.parse(JSON.stringify(genuine));

describe("verifyProof (T-9 cases)", () => {
  it("accepts the genuine proof and returns the signer and signed text", () => {
    const r = verifyProof(clone(), "onyx-1");
    expect(r.ok && r.signer).toBe("g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey");
    expect(r.ok && JSON.parse(r.data)).toMatchObject({ link: "commissions" });
  });
  it("refuses tampered data", () => {
    const t = clone();
    const d = JSON.parse(Buffer.from(t.signed.msgs[0].value.data, "base64").toString());
    d.link = "other";
    t.signed.msgs[0].value.data = Buffer.from(JSON.stringify(d)).toString("base64");
    expect(verifyProof(t, "onyx-1")).toEqual({ ok: false, reason: "bad signature" });
  });
  it("refuses an impostor signer", () => {
    const t = clone();
    t.signed.msgs[0].value.signer = "g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d";
    expect(verifyProof(t, "onyx-1")).toEqual({ ok: false, reason: "key does not match signer" });
  });
  it("refuses another chain, another document type and junk", () => {
    expect(verifyProof(clone(), "gnoland-1").ok).toBe(false);
    const t = clone();
    t.signed.msgs[0].type = "/vm.m_call";
    expect(verifyProof(t, "onyx-1").ok).toBe(false);
    expect(verifyProof({}, "onyx-1").ok).toBe(false);
    expect(verifyProof(null, "onyx-1").ok).toBe(false);
    const s = clone();
    s.signature.signature = "AAAA";
    expect(verifyProof(s, "onyx-1").ok).toBe(false);
  });
});

describe("link crypto", () => {
  const key = randomBytes(32);
  it("hashes to 64 lowercase hex, salt-dependent", () => {
    const salt = newSalt();
    const h = secretHash(salt, "zine", "https://example.com/zine.pdf");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(secretHash(newSalt(), "zine", "https://example.com/zine.pdf")).not.toBe(h);
  });
  it("round-trips a URL and refuses a wrong key or binding", () => {
    const s = seal(key, "https://example.com/暖簾?a=1", "page|zine|hash");
    expect(Object.keys(s).sort()).toEqual(["ciphertext", "iv", "tag"]); // no salt kept beside the hash
    expect(open(key, s, "page|zine|hash")).toBe("https://example.com/暖簾?a=1");
    expect(() => open(randomBytes(32), s, "page|zine|hash")).toThrow();
    expect(() => open(key, s, "page|other|hash")).toThrow();
  });
  it("accepts only a 32-byte base64 key", () => {
    expect(parseKey(randomBytes(32).toString("base64"))?.length).toBe(32);
    expect(parseKey(randomBytes(16).toString("base64"))).toBeNull();
    expect(parseKey(undefined)).toBeNull();
  });
});
