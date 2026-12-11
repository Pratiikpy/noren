"use client";

// Quick edits (F5, ADR-10, ADR-20): the owner approves once in Adena, and the
// browser then signs content edits to the owner's own home realm with a
// session key, without a wallet window each time.
//
// What the chain enforces (tm2/pkg/sdk/auth, gno.land/pkg/gnoland/app.go):
//   - allow_paths is the owner's home realm only, so the key cannot call the
//     hub, deploy code or touch auth (sessions can never sign auth messages);
//   - the gas fee, every storage deposit and any coins sent count against
//     spend_limit, and a refund never gives budget back, so a stolen key can
//     cost the owner at most 0.5 GNOT a day;
//   - the session ends at expires_at, or when the owner revokes it.
// Signing follows the path proven in TEST-PLAN T-7: the transaction is signed
// as the master, with the session account's number and sequence, and the
// session address on the signature. Adena creates only secp256k1 session keys
// (an Ed25519 key is refused with INVALID_FORMAT), so the key is secp256k1.

import type { SessionAccountInfo } from "@gnolang/gno-js-client";
import type { Tx } from "@gnolang/tm2-js-client";

import { chainRead, liveGasPrice, provider } from "./chain";
import { depositUgnot, feeForGas } from "./costs";
import { clearSlot, promotePending, readSlot, sealPending, unseal, type StoredSession } from "./session-store";

/**
 * The wallet, protobuf and curve libraries, about 280 KB compressed. They are
 * loaded the first time quick edits are turned on or used, so the editor does
 * not download them on every visit (6.2b).
 */
export type Tm2 = typeof import("@gnolang/tm2-js-client");
function libs() {
  return Promise.all([
    import("@gnolang/gno-js-client"),
    import("@gnolang/tm2-js-client"),
    import("@noble/hashes/sha2.js"),
    import("@noble/curves/secp256k1.js"),
  ]).then(([gno, tm2, hashes, curves]) => ({ gno, tm2, sha256: hashes.sha256, secp256k1: curves.secp256k1 }));
}
import type { SessionMessage } from "./tx";

/** ADR-10: 0.5 GNOT per day, for network fees and storage only. */
export const SESSION_SPEND_UGNOT = 500_000;
export const SESSION_PERIOD_SECONDS = 86_400;
export const SESSION_DAYS = [1, 7, 30] as const;
export const DEFAULT_SESSION_DAYS = 7;

const SECP_TYPE_URL = "/tm.PubKeySecp256k1";
/** Gas sent while simulating; the real gas is set from the simulation. */
const SIMULATION_GAS = 50_000_000;
/** Headroom on simulated gas, as Adena uses. */
const GAS_HEADROOM = 1.2;

export type SessionStatus =
  | { kind: "off" }
  | { kind: "on"; address: string; pubKey: string; expiresAt: number; spentUgnot: number; leftUgnot: number; resetsAt: number }
  /** A key is stored here but the chain no longer has it (expired or revoked elsewhere). */
  | { kind: "gone" };

/** A session the chain holds for an owner, from any browser. */
export type ChainSession = { address: string; pubKey: string; expiresAt: number; allowPaths: string[]; here: boolean };

export class SessionError extends Error {
  constructor(
    /** gone: forget the key and use Adena; budget: use Adena today; failed: stop and show the reason. */
    public readonly kind: "gone" | "budget" | "failed",
    message: string,
  ) {
    super(message);
  }
}

// ---------- the key encoding, allow path and messages ----------

function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * The value of the session_key Any: the compressed public key wrapped in a
 * protobuf PubKeySecp256k1 message, as T-7 proved. Raw key bytes are refused
 * with "TxDecodeError: invalid field num 0".
 */
export function sessionKeyValue(compressedPubKey: Uint8Array): string {
  if (compressedPubKey.length !== 33) throw new Error("expected a 33-byte compressed secp256k1 key");
  // The message has one field: key (field 1, length-delimited), so its bytes
  // are 0x0a, the length, then the key. Tested against the library's encoder.
  return b64(Uint8Array.from([0x0a, compressedPubKey.length, ...compressedPubKey]));
}

/** The single path a Noren session may call: the owner's home realm. */
export function allowPathFor(homePath: string): string {
  if (!/^gno\.land\/r\/[a-z0-9_.\/-]+\/home$/.test(homePath)) throw new Error(`not a home realm: ${homePath}`);
  return `vm/exec:${homePath}`;
}

export function createSessionMessage(master: string, pubKey: string, homePath: string, expiresAt: number): SessionMessage {
  return {
    type: "/auth.m_create_session",
    value: {
      creator: master,
      session_key: { type_url: SECP_TYPE_URL, value: pubKey },
      expires_at: String(expiresAt),
      allow_paths: [allowPathFor(homePath)],
      spend_limit: `${SESSION_SPEND_UGNOT}ugnot`,
      spend_period: String(SESSION_PERIOD_SECONDS),
    },
  };
}

export function revokeSessionMessage(master: string, pubKey: string): SessionMessage {
  return { type: "/auth.m_revoke_session", value: { creator: master, session_key: { type_url: SECP_TYPE_URL, value: pubKey } } };
}

export function revokeAllSessionsMessage(master: string): SessionMessage {
  return { type: "/auth.m_revoke_all_sessions", value: { creator: master } };
}

// ---------- what the chain says ----------

function ugnotOf(coins: string | undefined): number {
  const m = /^(\d+)ugnot$/.exec(coins ?? "");
  return m ? Number(m[1]) : 0;
}

/** The budget left in the current period, the way DeductSessionSpend counts it. */
export function budgetOf(s: Pick<SessionAccountInfo, "spend_limit" | "spend_used" | "spend_reset" | "spend_period">, nowSeconds: number): { spent: number; left: number; resetsAt: number } {
  const limit = ugnotOf(s.spend_limit);
  const period = Number(s.spend_period ?? 0);
  const reset = Number(s.spend_reset ?? 0);
  const fresh = period > 0 && nowSeconds >= reset + period;
  const spent = fresh ? 0 : ugnotOf(s.spend_used);
  return { spent, left: Math.max(0, limit - spent), resetsAt: fresh ? nowSeconds + period : reset + period };
}

/**
 * The latest block's time, which is what expiry and the spend period are
 * measured in. Never this computer's clock: a wrong clock would mark a live
 * key expired, or an expired one live.
 */
async function chainNow(): Promise<number> {
  const st = await chainRead((p) => p.getStatus());
  const t = Date.parse(st.sync_info.latest_block_time);
  if (!Number.isFinite(t)) throw new Error("gno.land did not say what time it is");
  return Math.floor(t / 1000);
}

/**
 * The chain's record of this browser's session, read twice before deciding it
 * is gone: a node a block behind can answer without a session that exists, and
 * forgetting the key then would make the owner approve quick edits again.
 */
async function liveSession(master: string, address: string): Promise<{ list: SessionAccountInfo[]; now: number; live: SessionAccountInfo | undefined }> {
  let [list, now] = await Promise.all([chainRead((p) => p.getSessions(master)), chainNow()]);
  let live = list.find((s) => s.address === address);
  if (!live) {
    await new Promise((r) => setTimeout(r, 1_500));
    [list, now] = await Promise.all([chainRead((p) => p.getSessions(master)), chainNow()]);
    live = list.find((s) => s.address === address);
  }
  return { list, now, live };
}

/** Said when a network error leaves it unknown whether an edit reached the chain. */
const UNKNOWN_OUTCOME = "Noren couldn't confirm whether this edit reached gno.land. Reload the page to see if it changed before trying again.";

/** The session_key value for a session listed by the chain (its JSON pubkey is the raw key). */
function pubKeyOf(s: SessionAccountInfo): string {
  const pk = s.public_key as { value?: unknown } | undefined;
  if (typeof pk?.value !== "string") return "";
  try {
    return sessionKeyValue(Uint8Array.from(atob(pk.value), (c) => c.charCodeAt(0)));
  } catch {
    return "";
  }
}

/** Every session the chain holds for master, marking the one this browser has. Throws if the chain can't be read. */
export async function chainSessions(master: string): Promise<ChainSession[]> {
  const [list, mine] = await Promise.all([chainRead((p) => p.getSessions(master)), readSlot(master)]);
  return list.map((s) => ({
    address: s.address,
    pubKey: pubKeyOf(s),
    expiresAt: Number(s.expires_at ?? 0),
    allowPaths: s.allow_paths ?? [],
    here: s.address === mine?.address,
  }));
}

/** Why a stored key no longer works, or null when the chain still honours it for homePath. */
function stale(row: StoredSession, live: SessionAccountInfo | undefined, homePath: string, now: number): string | null {
  if (!live) return "Quick edits were turned off for this page, so this edit goes through Adena.";
  if (Number(live.expires_at ?? 0) <= now) return "Quick edits have expired, so this edit goes through Adena.";
  if (row.homePath !== homePath || !(live.allow_paths ?? []).includes(allowPathFor(homePath))) {
    return "Quick edits in this browser are for a different page, so this edit goes through Adena.";
  }
  return null;
}

/** Whether quick edits are on for master in this browser, checked against the chain. Throws if the chain can't be read. */
export async function sessionStatus(master: string, homePath: string): Promise<SessionStatus> {
  const row = await readSlot(master);
  if (!row) return { kind: "off" };
  const { now, live } = await liveSession(master, row.address);
  if (stale(row, live, homePath, now) || !live) {
    await clearSlot(master);
    return { kind: "gone" };
  }
  const b = budgetOf(live, now);
  return { kind: "on", address: row.address, pubKey: row.pubKey, expiresAt: Number(live.expires_at), spentUgnot: b.spent, leftUgnot: b.left, resetsAt: b.resetsAt };
}

// ---------- turning quick edits on ----------

/**
 * Makes a new key for master and seals it in the pending slot. Returns the
 * messages for Adena: create the new session and, when this browser already
 * holds a live one, revoke it in the same signature so no orphan stays behind.
 */
export async function prepareSession(master: string, homePath: string, expiresAt: number): Promise<SessionMessage[]> {
  const { gno, secp256k1 } = await libs();
  const { GnoWallet } = gno;
  const priv = secp256k1.utils.randomSecretKey();
  try {
    const pubKey = sessionKeyValue(secp256k1.getPublicKey(priv, true));
    const address = await (await GnoWallet.fromPrivateKey(priv)).getAddress();
    await sealPending(master, priv, { homePath, address, pubKey, expiresAt });
    const old = await readSlot(master);
    const oldLive = old ? (await chainRead((p) => p.getSessions(master))).some((s) => s.address === old.address) : false;
    return [...(old && oldLive ? [revokeSessionMessage(master, old.pubKey)] : []), createSessionMessage(master, pubKey, homePath, expiresAt)];
  } finally {
    priv.fill(0);
  }
}

/** After Adena confirmed: the pending key becomes the one this browser uses. */
export async function confirmSession(master: string): Promise<void> {
  await promotePending(master);
  // Adena returns once the transaction is sent, which can be a block before
  // the chain lists the new key. Checking at once would find no session and
  // throw away a key that is about to be valid, so wait for it first.
  const row = await readSlot(master);
  if (row) await waitForSessions(master, (list) => list.includes(row.address));
}

/** How long to wait for the chain to show a session change, and how often to look. */
const SESSION_WAIT_MS = 60_000;
const SESSION_POLL_MS = 1_500;

/**
 * Waits until the chain's session list for master satisfies ok, or the wait
 * runs out (the caller then reads the chain as it is). Read errors count as
 * "not yet".
 */
export async function waitForSessions(master: string, ok: (addresses: string[]) => boolean): Promise<boolean> {
  const until = Date.now() + SESSION_WAIT_MS;
  for (;;) {
    const list = await chainRead((p) => p.getSessions(master)).catch(() => null);
    if (list && ok(list.map((s) => s.address))) return true;
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, SESSION_POLL_MS));
  }
}

/** After Adena refused or failed: drop the pending key; the active one is untouched. */
export async function abandonSession(master: string): Promise<void> {
  await clearSlot(master, "pending");
}

/** After a revoke of this browser's session (or all of them) went through. */
export async function forgetLocal(master: string): Promise<void> {
  await clearSlot(master);
}

// ---------- signing an edit ----------

/** The chain's own words for a failed transaction: the realm's panic, or the log's first line. */
function chainText(e: unknown, t: Tm2): string {
  const log = e instanceof t.TM2Error ? (e.log ?? "") : "";
  const all = `${e instanceof Error ? e.message : String(e)}\n${log}`;
  const panic = /panic: ([^\n"\\]+)/.exec(all);
  return panic ? panic[1].trim() : "";
}

/** Sorts a chain error into what the editor should do. t is the loaded tm2 library. */
export function classify(e: unknown, t: Tm2): SessionError {
  const { SessionExpiredError, SessionNotAllowedError, SessionNotFoundError, UnknownAddressError } = t;
  if (e instanceof SessionError) return e;
  if (e instanceof SessionExpiredError) return new SessionError("gone", "Quick edits have expired, so this edit goes through Adena.");
  if (e instanceof SessionNotFoundError || e instanceof UnknownAddressError) return new SessionError("gone", "Quick edits were turned off for this page, so this edit goes through Adena.");
  if (e instanceof SessionNotAllowedError) {
    // The same error covers a spend over the limit and a path the session may
    // not call; the log says which.
    return /spend limit|would be exceeded|limit exceeded|no spend limit/i.test(e.log ?? "")
      ? new SessionError("budget", "Today's quick-edit budget is used up, so this edit goes through Adena.")
      : new SessionError("gone", "Quick edits can't make this change, so it goes through Adena.");
  }
  return new SessionError("failed", chainText(e, t) || "The edit didn't go through. Nothing was saved.");
}

function txHash(tx: Tx, t: Tm2, sha256: (b: Uint8Array) => Uint8Array): string {
  return Array.from(sha256(t.Tx.encode(tx).finish()), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * Signs and sends calls to master's home realm with the session key, without
 * Adena. Returns the transaction hash. Throws SessionError: "gone" means the
 * chain no longer honours the key (it is forgotten), "budget" means today's
 * limit is reached (the key is kept), "failed" means nothing to fall back to.
 * landed, when given, checks the chain for the edit after a broadcast that
 * timed out, so a delivered edit is not reported as lost.
 */
export async function sendWithSession(
  master: string,
  homePath: string,
  calls: { func: string; args: string[] }[],
  opts: { storageBytes: number; memo?: string; landed?: () => Promise<boolean> },
): Promise<string> {
  const row = await readSlot(master);
  if (!row) throw new SessionError("gone", "Quick edits aren't on in this browser, so this edit goes through Adena.");
  let now: number;
  let live: SessionAccountInfo | undefined;
  try {
    ({ now, live } = await liveSession(master, row.address));
  } catch {
    throw new SessionError("failed", "Couldn't reach gno.land. Nothing was sent; try again in a moment.");
  }
  const why = stale(row, live, homePath, now);
  if (why || !live) {
    await clearSlot(master);
    throw new SessionError("gone", why ?? "Quick edits have ended for this page, so this edit goes through Adena.");
  }

  let priv: Uint8Array;
  try {
    priv = await unseal(row);
  } catch {
    // The browser's wrapping key changed (site data was cleared in part): the
    // sealed key can't be opened again, so it is useless here.
    await clearSlot(master);
    throw new SessionError("gone", "This browser can't open its quick-edit key any more, so this edit goes through Adena.");
  }
  const { gno, tm2, sha256 } = await libs();
  const { GnoWallet, MsgCall, decodeTxMessages } = gno;
  try {
    const wallet = await GnoWallet.fromPrivateKey(priv);
    const prov = await provider();
    wallet.connect(prov);
    const signOpts = { accountNumber: String(live.account_number ?? "0"), sequence: String(live.sequence ?? "0") };
    const deposit = depositUgnot(opts.storageBytes);
    const price = await liveGasPrice();
    const build = (gas: number): Tx => ({
      messages: calls.map((c) => ({
        type_url: "/vm.m_call",
        value: MsgCall.encode({ caller: master, send: "", max_deposit: deposit > 0 ? `${deposit}ugnot` : "", pkg_path: homePath, func: c.func, args: c.args }).finish(),
      })),
      fee: { gas_wanted: BigInt(gas), gas_fee: `${feeForGas(gas, price)}ugnot` },
      memo: opts.memo ?? "noren quick edit",
      signatures: [],
    });
    const sign = async (gas: number) => {
      const signed = await wallet.signTransaction(build(gas), decodeTxMessages, signOpts);
      signed.signatures[0].session_addr = row.address;
      return signed;
    };

    let gas: number;
    try {
      gas = Math.ceil(Number(await prov.estimateGas(await sign(SIMULATION_GAS))) * GAS_HEADROOM);
    } catch (e) {
      throw await settle(master, classify(e, tm2));
    }
    const fee = feeForGas(gas, price);
    if (fee + deposit > budgetOf(live, now).left) {
      throw new SessionError("budget", "Today's quick-edit budget is used up, so this edit goes through Adena.");
    }
    const tx = await sign(gas);
    try {
      const res = await wallet.sendTransaction(tx, tm2.TransactionEndpoint.BROADCAST_TX_COMMIT);
      return String(res.hash);
    } catch (e) {
      // A network error after the node took the transaction: check the chain
      // before saying nothing was saved, so a retry does not publish twice.
      if (!(e instanceof tm2.TM2Error)) {
        if (opts.landed && (await opts.landed().catch(() => false))) return txHash(tx, tm2, sha256);
        // The node may have taken it: never say nothing was saved when that isn't known.
        throw new SessionError("failed", UNKNOWN_OUTCOME);
      }
      throw await settle(master, classify(e, tm2));
    }
  } finally {
    priv.fill(0);
  }
}

/** Forgets the key when the chain says it is gone, then hands the error on. */
async function settle(master: string, err: SessionError): Promise<SessionError> {
  if (err.kind === "gone") await clearSlot(master);
  return err;
}
