"use client";

// The Adena wallet, as dApps see it through window.adena. Every state and
// error code here was observed with the real Adena 1.23.1 extension on onyx
// (TEST-PLAN T-17):
//   - no extension: window.adena is undefined
//   - locked: Adena opens its password screen and the call resolves after unlock
//   - already connected: code 4001, ALREADY_CONNECTED
//   - rejected signature: code 4000, TRANSACTION_REJECTED
//   - not enough GNOT: shown only inside Adena, so we check the balance first
//   - wrong network: Adena still offers to sign, so we switch first

import { config } from "./config";
import { gnot } from "./gno";
import { depositUgnot, feeUgnot, gasFor } from "./costs";
import type { AdenaMessage } from "./tx";

type AdenaResponse<T> = { status: "success" | "failure"; code: number; type: string; message: string; data: T };

type AdenaApi = {
  AddEstablish(name: string): Promise<AdenaResponse<unknown>>;
  GetAccount(): Promise<AdenaResponse<{ address: string; coins: string; chainId: string; status: string }>>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse<{ chainId: string }>>;
  DoContract(req: { messages: AdenaMessage[]; gasFee: number; gasWanted: number; memo?: string }): Promise<AdenaResponse<{ hash?: string; error?: unknown }>>;
  SignArbitrary(req: { signer: string; data: string; purpose: string }): Promise<AdenaResponse<SignedProof>>;
};

export type SignedProof = {
  signed: unknown;
  signature: { pubKey: { typeUrl: string; value: string }; signature: string };
};

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

export class WalletError extends Error {
  constructor(
    public readonly kind: "missing" | "rejected" | "wrong-network" | "insufficient" | "failed",
    message: string,
  ) {
    super(message);
  }
}

export function adena(): AdenaApi {
  if (typeof window === "undefined" || !window.adena) {
    throw new WalletError("missing", "Adena isn't installed in this browser.");
  }
  return window.adena;
}

export function hasAdena(): boolean {
  return typeof window !== "undefined" && !!window.adena;
}

export type Account = { address: string; balanceUgnot: number; chainId: string };

function parseUgnot(coins: string): number {
  const m = /(\d+)ugnot/.exec(coins ?? "");
  return m ? Number(m[1]) : 0;
}

/** Connects Noren to Adena (once per site) and returns the active account. */
export async function connect(): Promise<Account> {
  const a = adena();
  const res = await a.AddEstablish("Noren");
  if (res.status !== "success" && res.type !== "ALREADY_CONNECTED") {
    throw new WalletError("rejected", "Adena didn't connect. You can try again whenever you like.");
  }
  return account();
}

export async function account(): Promise<Account> {
  const res = await adena().GetAccount();
  if (res.status !== "success") {
    throw new WalletError("rejected", "Connect Adena to continue.");
  }
  // Adena reports the balance on whatever network it is set to. On another
  // network that is not the balance that pays here, so it is read from
  // Noren's own chain instead, and the sheets can still say what a payment
  // needs before Adena is asked to switch.
  const onOurChain = res.data.chainId === config.chainId;
  const balance = onOurChain
    ? parseUgnot(res.data.coins)
    : await import("./chain").then((c) => c.balanceUgnot(res.data.address)).catch(() => parseUgnot(res.data.coins));
  return { address: res.data.address, balanceUgnot: balance, chainId: res.data.chainId };
}

/** Makes sure Adena is on the network Noren runs on, asking to switch if needed. */
export async function ensureNetwork(): Promise<Account> {
  let acc = await account();
  if (acc.chainId === config.chainId) return acc;
  const res = await adena().SwitchNetwork(config.chainId);
  if (res.status !== "success") {
    throw new WalletError("wrong-network", `Switch Adena to ${networkName()} to continue.`);
  }
  acc = await account();
  if (acc.chainId !== config.chainId) {
    throw new WalletError("wrong-network", `Switch Adena to ${networkName()} to continue.`);
  }
  return acc;
}

export function networkName(): string {
  if (config.chainId === "onyx-1") return "the gno.land testnet (Onyx)";
  if (config.chainId === "gnoland-1") return "gno.land";
  return `the ${config.chainId} network`;
}

/**
 * Signs and sends messages. spendUgnot is what the messages send and
 * storageBytes what they are expected to add to chain state (costs.ts). The
 * balance is checked first, because Adena would only show "insufficient
 * funds" inside its own window. Adena simulates the transaction and sets the
 * final gas itself; the gas sent here is the measured budget.
 */
export async function send(
  messages: AdenaMessage[],
  opts: { spendUgnot?: number; storageBytes?: number; memo?: string } = {},
): Promise<string> {
  const { spendUgnot = 0, storageBytes = 0, memo = "noren" } = opts;
  const acc = await ensureNetwork();
  const gasWanted = gasFor(messages);
  const gasFee = feeUgnot(messages);
  const needed = spendUgnot + gasFee + depositUgnot(storageBytes);
  if (acc.balanceUgnot < needed) {
    throw new WalletError(
      "insufficient",
      `This needs about ${gnot(needed)} GNOT including the network fee and storage deposit, and the wallet holds ${gnot(acc.balanceUgnot)} GNOT.`,
    );
  }
  const res = await adena().DoContract({ messages, gasFee, gasWanted, memo });
  if (res.status === "success" && res.data?.hash) return res.data.hash;
  if (res.code === 4000 || res.type === "TRANSACTION_REJECTED") {
    throw new WalletError("rejected", "Nothing was sent. You cancelled in Adena.");
  }
  throw new WalletError("failed", chainError(res));
}

/** Turns a failed transaction into the words the realm used, when it gave any. */
function chainError(res: AdenaResponse<{ error?: unknown }>): string {
  const text = JSON.stringify(res.data?.error ?? res.message ?? "");
  if (/already exists/i.test(text)) {
    return "A home realm already exists at this name and this wallet can't replace it. Use your wallet address for the page instead.";
  }
  const panic = /panic: ([^"\\]+)/.exec(text) ?? /"message":"([^"]+)"/.exec(text);
  return panic ? panic[1].trim() : res.message || "The transaction failed on chain.";
}

export async function signProof(signer: string, data: string, purpose: string): Promise<SignedProof> {
  const res = await adena().SignArbitrary({ signer, data, purpose });
  if (res.status !== "success") throw new WalletError("rejected", "The signature was cancelled.");
  return res.data;
}
