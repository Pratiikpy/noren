// Checks an Adena SignArbitrary result: the wallet signed a document whose
// one message is "sign/MsgSignData" carrying our challenge. Ported from the
// verifier that passed TEST-PLAN T-9 (genuine accepted; replay, tampered data,
// impostor signer and expiry refused). Pure: no I/O, so it is unit-tested.
//
// The signed bytes are the document as sorted JSON (Amino sign-doc rules, the
// same encoding the wallet signs), hashed with SHA-256 and signed with
// secp256k1. The signer's address is bech32("g", RIPEMD160(SHA256(pubkey))).

import { encodeCharacterSet, sortedJsonStringify, stringToUTF8 } from "@gnolang/tm2-js-client";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bech32 } from "@scure/base";

export type SignedProof = {
  signed: {
    chain_id: string;
    msgs: { type: string; value: { signer: string; data: string } }[];
    [k: string]: unknown;
  };
  signature: { pubKey: { type?: string; value: string }; signature: string };
};

/**
 * origin is the website the wallet itself wrote into the signed message, when
 * it does (Adena's master adds it; 1.23.1 does not). undefined when absent.
 */
export type ProofResult = { ok: true; signer: string; data: string; origin?: string } | { ok: false; reason: string };

export function addressOfPubKey(pub: Uint8Array): string {
  return bech32.encode("g", bech32.toWords(ripemd160(sha256(pub))));
}

function b64(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return null;
  return Uint8Array.from(Buffer.from(s, "base64"));
}

function isProofShape(p: unknown): p is SignedProof {
  if (!p || typeof p !== "object") return false;
  const { signed, signature } = p as SignedProof;
  return (
    !!signed && typeof signed === "object" && typeof signed.chain_id === "string" && Array.isArray(signed.msgs) &&
    signed.msgs.every((m) => !!m && typeof m === "object" && typeof m.type === "string" && !!m.value && typeof m.value === "object") &&
    !!signature && typeof signature === "object" && typeof signature.signature === "string" &&
    !!signature.pubKey && typeof signature.pubKey.value === "string"
  );
}

/**
 * Verifies the proof and returns the signer and the exact text they signed.
 * It does not judge that text: the caller compares it with the challenge it
 * issued, which carries the nonce, purpose, page, link and expiry.
 */
export function verifyProof(proof: unknown, chainId: string): ProofResult {
  if (!isProofShape(proof)) return { ok: false, reason: "not a signed document" };
  const { signed, signature } = proof;
  if (signed.msgs.length !== 1 || signed.msgs[0].type !== "sign/MsgSignData") return { ok: false, reason: "wrong document type" };
  if (signed.chain_id !== chainId) return { ok: false, reason: "signed for another chain" };
  const { signer, data } = signed.msgs[0].value ?? {};
  if (typeof signer !== "string" || typeof data !== "string") return { ok: false, reason: "malformed message" };
  const pub = b64(signature.pubKey.value);
  const sig = b64(signature.signature);
  if (!pub || !sig || pub.length !== 33 || sig.length !== 64) return { ok: false, reason: "malformed key or signature" };
  if (addressOfPubKey(pub) !== signer) return { ok: false, reason: "key does not match signer" };
  const bytes = stringToUTF8(encodeCharacterSet(sortedJsonStringify(signed)));
  let valid = false;
  try {
    valid = secp256k1.verify(sig, sha256(bytes), pub, { prehash: false, lowS: false });
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "bad signature" };
  const text = Buffer.from(data, "base64").toString("utf8");
  const origin = (signed.msgs[0].value as { origin?: unknown }).origin;
  if (origin !== undefined && typeof origin !== "string") return { ok: false, reason: "malformed origin" };
  return { ok: true, signer, data: text, ...(origin !== undefined ? { origin } : {}) };
}
