// Calls to the Noren server from the browser, and the owner proofs they need:
// the server issues a challenge, Adena signs it (a signature, not a
// transaction: it moves no funds), and the proof goes with the request. See
// src/server/unlock.ts for what the server checks.

import { signProof, WalletError } from "./adena";

export async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The Noren server answered ${res.status}.`);
  return json;
}

export type ProofPurpose = "set-link" | "reveal" | "alerts";

const WHY: Record<ProofPurpose, string> = {
  "set-link": "Store a paid link's address on Noren",
  reveal: "Open a paid link on Noren",
  alerts: "Change your Noren alerts",
};

/** A signed Noren challenge for purpose, from signer, about page and link. */
export async function prove(purpose: ProofPurpose, signer: string, page: string, link: string, urlHash?: string) {
  const { text } = await post<{ text: string }>("/api/challenge", { purpose, page, link, ...(urlHash ? { urlHash } : {}) });
  try {
    return await signProof(signer, text, WHY[purpose]);
  } catch (e) {
    throw e instanceof WalletError ? e : new Error("Adena did not sign.");
  }
}
