// Throwaway secp256k1 wallets for the server tests, signing exactly as
// Adena's SignArbitrary does (TEST-PLAN T-9). Test code only.

import { encodeCharacterSet, sortedJsonStringify, stringToUTF8 } from "@gnolang/tm2-js-client";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { sha256 } from "@noble/hashes/sha2.js";

import { addressOfPubKey } from "./proof";

export type Wallet = { priv: Uint8Array; address: string };

export function wallet(): Wallet {
  const priv = secp256k1.utils.randomSecretKey();
  return { priv, address: addressOfPubKey(secp256k1.getPublicKey(priv, true)) };
}

/** A SignArbitrary result over text; origin is what newer Adena adds to the message. */
export function sign(w: Wallet, text: string, chainId = "onyx-1", origin?: string) {
  const value = { signer: w.address, data: Buffer.from(text).toString("base64"), ...(origin ? { origin, purpose: "noren" } : {}) };
  const signed = {
    chain_id: chainId, account_number: "0", sequence: "0", fee: { amount: [], gas: "0" }, memo: "",
    msgs: [{ type: "sign/MsgSignData", value }],
  };
  const digest = sha256(stringToUTF8(encodeCharacterSet(sortedJsonStringify(signed))));
  const sig = secp256k1.sign(digest, w.priv, { prehash: false });
  return {
    signed,
    signature: { pubKey: { typeUrl: "/tm.PubKeySecp256k1", value: Buffer.from(secp256k1.getPublicKey(w.priv, true)).toString("base64") }, signature: Buffer.from(sig).toString("base64") },
  };
}
