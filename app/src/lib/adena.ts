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
import { depositUgnot, feeForGas, gasFor, STORAGE, worstDepositUgnot } from "./costs";
import { liveGasPrice } from "./chain";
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
    public readonly kind: "missing" | "rejected" | "wrong-network" | "wrong-account" | "insufficient" | "failed",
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

/** balanceKnown is false when the balance on Noren's chain could not be read; send() reads it again before signing. */
export type Account = { address: string; balanceUgnot: number; balanceKnown: boolean; chainId: string };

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
  // Another network's balance is never shown as this one's: unread is unknown.
  const onOurChain = res.data.chainId === config.chainId;
  if (onOurChain) return { address: res.data.address, balanceUgnot: parseUgnot(res.data.coins), balanceKnown: true, chainId: res.data.chainId };
  const read = await import("./chain").then((c) => c.balanceUgnot(res.data.address)).then((b) => ({ b, ok: true }), () => ({ b: Number.POSITIVE_INFINITY, ok: false }));
  return { address: res.data.address, balanceUgnot: read.b, balanceKnown: read.ok, chainId: res.data.chainId };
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
  // The messages were built for one wallet; if Adena moved to another since, say so plainly.
  const signer = signerOf(messages[0]);
  if (signer && signer !== acc.address) {
    throw new WalletError("wrong-account", `Adena is on another account now. Switch Adena back to ${signer.slice(0, 8)}…${signer.slice(-4)} and try again.`);
  }
  const gasWanted = gasFor(messages);
  const gasFee = feeForGas(gasWanted, await liveGasPrice());
  // The worst case, with room for the storage index to grow under this write.
  const needed = spendUgnot + gasFee + worstDepositUgnot(storageBytes);
  if (acc.balanceUgnot < needed) {
    throw new WalletError(
      "insufficient",
      `This needs about ${gnot(needed)} GNOT including the network fee and storage deposit, and the wallet holds ${gnot(acc.balanceUgnot)} GNOT.`,
    );
  }
  // Each message may take at most this much storage deposit, so a write larger
  // than estimated fails instead of being charged silently (an empty cap means
  // the chain's default of 100 GNOT per message).
  const cap = maxDepositUgnot(storageBytes);
  const capped = messages.map((m) => ("max_deposit" in m.value ? { ...m, value: { ...m.value, max_deposit: `${cap}ugnot` } } : m)) as AdenaMessage[];
  const res = await adena().DoContract({ messages: capped, gasFee, gasWanted, memo });
  if (res.status === "success" && res.data?.hash) return res.data.hash;
  if (res.code === 4000 || res.type === "TRANSACTION_REJECTED") {
    throw new WalletError("rejected", "Nothing was sent. You cancelled in Adena.");
  }
  throw new WalletError("failed", chainError(res));
}

/** Who the messages are signed for: the caller of a call, the creator of a deploy. */
function signerOf(m: AdenaMessage | undefined): string {
  const v = (m?.value ?? {}) as { caller?: string; creator?: string; from_address?: string };
  return v.caller ?? v.creator ?? v.from_address ?? "";
}

/**
 * The storage deposit cap per message: twice the estimate plus room for the
 * storage index to grow (costs.ts indexGrowth). A cap only bounds the charge;
 * the chain takes what the write really stores.
 */
export function maxDepositUgnot(storageBytes: number): number {
  return depositUgnot(2 * storageBytes + STORAGE.indexGrowth);
}

/** Realm refusals in words a person can act on; anything else is passed on as the realm said it. */
const KNOWN_REFUSALS: [RegExp, string][] = [
  [/already exists/i, "A page already exists there, and this wallet can't replace it. Nothing was charged beyond the network fee."],
  [/username for this address already registered|already has a name/i, "This wallet already has a gno.land name, so a second one can't be registered. Reload the editor: it will open your existing page."],
  [/max.?deposit|storage deposit .*exceed/i, "This change needed more storage than Noren estimated, so nothing was stored. Try again; if it repeats, make the content a little shorter."],
  [/a goal lasts between/i, "A goal can run from about 8 minutes to about 180 days."],
  [/takes no new goals|use the newer one/i, "This page is still on an older Noren hub. Press Publish changes in the editor to move it, then start the goal."],
  [/goal is not open|no open goal|goal has ended/i, "This goal is no longer taking pledges. Nothing was sent."],
  [/payments must come straight from a wallet/i, "Payments must be signed directly in Adena. Nothing was sent."],
  [/attach ugnot, and only ugnot/i, "Payments are in GNOT only. Nothing was sent."],
];

/** Turns a failed transaction into words a person can act on. */
function chainError(res: AdenaResponse<{ error?: unknown }>): string {
  const text = JSON.stringify(res.data?.error ?? res.message ?? "");
  for (const [re, words] of KNOWN_REFUSALS) if (re.test(text)) return words;
  const panic = /panic: ([^"\\]+)/.exec(text) ?? /"message":"([^"]+)"/.exec(text);
  return panic ? `gno.land refused it: ${panic[1].trim()}` : res.message || "The transaction failed on chain. Nothing was sent beyond the network fee.";
}

export async function signProof(signer: string, data: string, purpose: string): Promise<SignedProof> {
  const res = await adena().SignArbitrary({ signer, data, purpose });
  if (res.status !== "success") throw new WalletError("rejected", "The signature was cancelled.");
  return res.data;
}
