// Reads from the chain over RPC with the official gno-js-client. Works on the
// server and in the browser. The chain is the source of truth (ADR-5): pages,
// money and supporters are read here, never from a Noren database.

import type { GnoJSONRPCProvider } from "@gnolang/gno-js-client";

import { config } from "./config";
import { isAddress, isNymName, REACTIONS } from "./gno";
import { homePath } from "./home-source";
import { results, type Decoded, type TypedValue } from "./typed";
import { toEma, toGoal, toHubPage, toStreetPage, type Ema, type Goal, type HubPage, type StreetPage } from "./views";

// The public RPC sometimes hangs a call for about 85 s before its gateway
// answers 502, and answers 502 at once under bursts. The client library has no
// timeout, so every read here is bounded, retried and rate-capped.
const READ_TIMEOUT_MS = 5_000;
/** A read with no answer by now is sent again in parallel; the first answer wins. */
const HEDGE_MS = 1_500;
/** Gateway errors come back fast and are retried a few times; a timeout already cost seconds (and a hedge), so once. */
const READ_RETRIES = 3;
const TIMEOUT_RETRIES = 1;
const MAX_IN_FLIGHT = 6;

/** A chain read that did not answer in time; safe to retry, never a "no" answer. */
export class ChainTimeout extends Error {
  constructor() {
    super("gno.land did not answer in time");
    this.name = "ChainTimeout";
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ChainTimeout()), ms);
  });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

let inFlight = 0;
const waiting: (() => void)[] = [];

async function slot<T>(run: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_IN_FLIGHT) await new Promise<void>((resolve) => waiting.push(resolve));
  inFlight++;
  try {
    return await run();
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}

/** Gateway errors, timeouts and dropped connections: worth another try. */
export function isTransient(e: unknown): boolean {
  if (e instanceof ChainTimeout) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /Bad status on response: (408|429|5\d\d)|fetch failed|network|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket hang up|Failed to fetch|Load failed/i.test(msg);
}

type JsonRpcRequest = { jsonrpc: "2.0"; id: number | string; method: string; params?: unknown };

/**
 * The JSON-RPC transport for chain reads: one POST per call, cancelled at its
 * deadline (the library's own client has none), and no version handshake
 * first: the node's /status call is the one most often left hanging.
 */
class BoundedHttpClient {
  constructor(private readonly url: string) {}
  async execute(request: JsonRpcRequest): Promise<unknown> {
    let res: Response;
    try {
      res = await fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      });
    } catch (e) {
      if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new ChainTimeout();
      throw e;
    }
    if (res.status >= 400) throw new Error(`Bad status on response: ${res.status}`);
    const body = (await res.json()) as { error?: unknown };
    if (body.error) throw new Error(JSON.stringify(body.error));
    return body;
  }
  disconnect(): void {}
}

let providerPromise: Promise<GnoJSONRPCProvider> | null = null;

export function provider(): Promise<GnoJSONRPCProvider> {
  if (!providerPromise) {
    // The client library (protobuf and crypto) loads on the first chain read,
    // so a page that never reads the chain from the browser never downloads it.
    const created = Promise.all([import("@gnolang/gno-js-client"), import("@gnolang/tm2-js-client")]).then(
      async ([{ GnoJSONRPCProvider }, { Tm2Client }]) => {
        const client = await Tm2Client.create(new BoundedHttpClient(config.rpcUrl) as unknown as Parameters<typeof Tm2Client.create>[0]);
        return new (GnoJSONRPCProvider as unknown as new (c: typeof client) => GnoJSONRPCProvider)(client);
      },
    );
    providerPromise = created;
    created.catch(() => {
      if (providerPromise === created) providerPromise = null;
    });
  }
  return providerPromise;
}

/** A Go string literal for a qeval expression; only safe characters are allowed. */
function arg(s: string): string {
  if (!/^[a-z0-9_.\-]*$/i.test(s)) throw new Error("invalid argument");
  return `"${s}"`;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function once<T>(call: (p: GnoJSONRPCProvider) => Promise<T>, ms: number): Promise<T> {
  return slot(async () => withTimeout(call(await provider()), ms));
}

/**
 * One attempt. A read with no answer after HEDGE_MS is sent a second time and
 * the first answer wins; reads change nothing, so this is safe. An error that
 * comes back before then is returned at once, and both sends share one deadline.
 */
function hedged<T>(call: (p: GnoJSONRPCProvider) => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let pending = 1;
    let firstError: unknown;
    const ok = (v: T) => {
      clearTimeout(hedge);
      resolve(v);
    };
    const failed = (e: unknown) => {
      firstError ??= e;
      if (--pending === 0) reject(firstError);
    };
    const hedge = setTimeout(() => {
      pending++;
      once(call, READ_TIMEOUT_MS - HEDGE_MS).then(ok, failed);
    }, HEDGE_MS);
    once(call, READ_TIMEOUT_MS).then(ok, (e: unknown) => {
      clearTimeout(hedge);
      failed(e);
    });
  });
}

/**
 * Runs one chain read with a deadline, inside the parallel cap, hedged when
 * slow and retried on gateway errors and timeouts. Never for transactions.
 */
export async function chainRead<T>(call: (p: GnoJSONRPCProvider) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await hedged(call);
    } catch (e) {
      if (!isTransient(e) || attempt >= (e instanceof ChainTimeout ? TIMEOUT_RETRIES : READ_RETRIES)) throw e;
      await pause(300 * (attempt + 1) + Math.random() * 300);
    }
  }
}

async function evalJSON(pkg: string, expr: string): Promise<Decoded[]> {
  const raw = await chainRead((p) => p.evaluateExpressionJSON(pkg, expr));
  return results(raw as unknown as { results?: TypedValue[] });
}

/** The realm exists but has no such name: an older template, or someone's own code. */
function isNotDeclared(e: unknown): boolean {
  return /not declared|undefined: |name .* not declared/i.test(e instanceof Error ? e.message : String(e));
}

function isMissingPackage(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  return /invalid package path|package not found|unknown package|not deployed|parked/i.test(msg);
}

/** The hub's view of a page, or null when the address has no Noren page. */
export async function getHubPage(owner: string): Promise<HubPage | null> {
  return getHubPageAt(config.hubPath, owner);
}

/** A page as one particular hub version sees it (older versions have fewer fields). */
export async function getHubPageAt(hubPath: string, owner: string): Promise<HubPage | null> {
  const [view, ok] = await evalJSON(hubPath, `GetPage(${arg(owner)})`);
  return ok === true ? toHubPage(view) : null;
}

/**
 * The page on the newest earlier hub that has it, for an owner whose page is
 * not on the current hub yet. A hub version that is not on this chain is skipped.
 */
export async function getPreviousHubPage(owner: string): Promise<{ hubPath: string; page: HubPage } | null> {
  const all = await getPreviousHubPages(owner);
  return all[0] ?? null;
}

/** The page on every earlier hub that has it, newest hub first, read in parallel. */
export async function getPreviousHubPages(owner: string): Promise<{ hubPath: string; page: HubPage }[]> {
  const found = await Promise.all(
    config.previousHubPaths.map(async (hubPath) => {
      try {
        const page = await getHubPageAt(hubPath, owner);
        return page ? { hubPath, page } : null;
      } catch (e) {
        if (isMissingPackage(e)) return null;
        throw e;
      }
    }),
  );
  return found.filter((x): x is { hubPath: string; page: HubPage } => x !== null);
}

export async function getEma(owner: string, count = 30): Promise<Ema[]> {
  const [list] = await evalJSON(config.hubPath, `Ema(${arg(owner)}, ${Math.max(1, Math.min(100, count))})`);
  return Array.isArray(list) ? list.map(toEma) : [];
}

/**
 * One call's worth of the Noren street: listed pages in opening order from
 * cursor, and the cursor for the next call (0 when there are no more).
 */
export async function getStreet(cursor = 0, count = 50): Promise<{ pages: StreetPage[]; next: number }> {
  const [list, next] = await evalJSON(config.hubPath, `Street(${Math.max(0, Math.trunc(cursor))}, ${Math.max(1, Math.min(50, Math.trunc(count)))})`);
  if (!Array.isArray(list) || typeof next !== "number") throw new Error("unexpected Street answer");
  return { pages: list.map(toStreetPage), next };
}

/** Every listed page, following the cursor (bounded to 40 calls, 2,000 pages). */
export async function getWholeStreet(): Promise<StreetPage[]> {
  const out: StreetPage[] = [];
  let cursor = 0;
  for (let i = 0; i < 40; i++) {
    const { pages, next } = await getStreet(cursor, 50);
    out.push(...pages);
    if (!next) break;
    cursor = next;
  }
  return out;
}

export async function addressOf(name: string): Promise<string> {
  const [addr] = await evalJSON(config.hubPath, `AddressOf(${arg(name)})`);
  return typeof addr === "string" ? addr : "";
}

/** gno.land names change rarely; each is read at most every five minutes per process. */
const NAME_TTL_MS = 5 * 60_000;
const NO_NAME_TTL_MS = 15_000;
const NAME_CACHE_MAX = 5_000;
const names = new Map<string, { at: number; ttl: number; name: Promise<string> }>();

export function nameOf(addr: string): Promise<string> {
  const hit = names.get(addr);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.name;
  const entry = { at: Date.now(), ttl: NAME_TTL_MS, name: Promise.resolve("") };
  entry.name = evalJSON(config.hubPath, `NameOf(${arg(addr)})`).then(([n]) => {
    const name = typeof n === "string" ? n : "";
    if (!name) entry.ttl = NO_NAME_TTL_MS;
    return name;
  });
  if (names.size >= NAME_CACHE_MAX) names.delete(names.keys().next().value as string);
  names.set(addr, entry);
  entry.name.catch(() => names.delete(addr));
  return entry.name;
}

/** Drops a cached name, after a transaction that registered one. */
export function forgetName(addr: string): void {
  names.delete(addr);
}

/**
 * Whether a gno.land name (or a look-alike of it) is already registered,
 * using the same canonical check r/sys/namereg/v0 applies on Register.
 */
export async function isNameTaken(name: string): Promise<boolean> {
  const [, taken] = await evalJSON("gno.land/r/sys/users", `IsCanonicalTaken(${arg(name)})`);
  return taken === true;
}

/** A home realm's content. Pages on page/v0 and page/v1 have no social or layout (read as ""). */
export type HomeFields = { name: string; bio: string; avatar: string; theme: string; links: string; social: string; layout: string; hidden: string };

export type HomeStatus =
  | { kind: "none" }
  | { kind: "noren"; fields: HomeFields }
  /** A home realm that is not a Noren page (someone's own code). */
  | { kind: "other" };

/** What is deployed at a home realm path. */
export async function getHomeStatus(path: string): Promise<HomeStatus> {
  try {
    // Pages on the current template keep their content in pg (page/v0);
    // pages on older templates have a Fields() function instead.
    // Hidden blocks live in the home realm itself (ADR-34); older templates have
    // none. Only "not declared" means none: a failed read must not show blocks
    // the owner hid.
    const [r, hidden] = await Promise.all([
      evalJSON(path, "pg.Fields()").catch((e: unknown) => {
        if (!isNotDeclared(e)) throw e;
        return evalJSON(path, "Fields()");
      }),
      evalJSON(path, "hide").then(
        ([h]) => (typeof h === "string" ? h : ""),
        (e: unknown) => {
          if (isNotDeclared(e) || isMissingPackage(e)) return "";
          throw e;
        },
      ),
    ]);
    const [name, bio, avatar, theme, links, social, layout] = r.map((v) => (typeof v === "string" ? v : ""));
    return { kind: "noren", fields: { name, bio, avatar, theme, links, social: social ?? "", layout: layout ?? "", hidden } };
  } catch (e) {
    if (isMissingPackage(e)) return { kind: "none" };
    if (isNotDeclared(e)) return { kind: "other" };
    throw e;
  }
}

/** A Noren home realm's content, or null when there is none at path. */
export async function getHomeFields(path: string): Promise<HomeFields | null> {
  const st = await getHomeStatus(path);
  return st.kind === "noren" ? st.fields : null;
}

export type ResolvedPage = {
  address: string;
  name: string;
  /** Where the page lives: the name's home if it has one, else the address's. */
  homePath: string;
  fields: HomeFields | null;
  hub: HubPage | null;
  /** The name's home path holds someone's own (non-Noren) realm. */
  otherHome?: boolean;
};

/**
 * Resolves a handle from a URL (a nym name or a g1 address) to a page, the
 * same way gnoweb's /u/ page does: the name's home realm first, then the
 * address's.
 */
export async function resolvePage(handle: string): Promise<ResolvedPage | null> {
  let address = "";
  let name = "";
  if (isAddress(handle)) {
    address = handle;
    name = await nameOf(handle);
  } else if (isNymName(handle) || /^[a-z][a-z0-9_-]{2,63}$/.test(handle)) {
    name = handle;
    address = await addressOf(handle);
    if (!address) return null;
  } else {
    return null;
  }
  const candidates = name ? [homePath(name), homePath(address)] : [homePath(address)];
  // Both home candidates and the hub are read at once; the name's home wins.
  const [statuses, hub] = await Promise.all([
    Promise.all(
      candidates.map((c, i) =>
        getHomeStatus(c).catch((e: unknown): HomeStatus => {
          // The first candidate is the page itself; a later one is only a fallback.
          if (i === 0) throw e;
          return { kind: "none" };
        }),
      ),
    ),
    getHubPage(address),
  ]);
  let fields: HomeFields | null = null;
  let path = candidates[0];
  const found = statuses.findIndex((st) => st.kind === "noren");
  if (found >= 0) {
    const st = statuses[found];
    fields = st.kind === "noren" ? st.fields : null;
    path = candidates[found];
  }
  const otherHome = found !== 0 && statuses[0].kind === "other";
  if (!fields && !hub && !otherHome) return null;
  return { address, name, homePath: path, fields, hub, otherHome };
}

export async function chainHeight(): Promise<number> {
  return Number(await chainRead((p) => p.getBlockNumber()));
}

export async function balanceUgnot(address: string): Promise<number> {
  return Number(await chainRead((p) => p.getBalance(address, "ugnot")));
}

/** Whether fan has paid page before (a first payment leaves a storage deposit). */
export async function isSupporter(page: string, fan: string): Promise<boolean> {
  const [yes] = await evalJSON(config.hubPath, `IsSupporter(${arg(page)}, ${arg(fan)})`);
  return yes === true;
}

/** A 応援 seal: a page this wallet has supported, by its gno.land name when it has one. */
export type Seal = { address: string; handle: string };

/** The seals a wallet wears: every page it has supported, oldest first. */
export async function getSeals(fan: string): Promise<Seal[]> {
  const [list] = await evalJSON(config.hubPath, `SupportedPages(${arg(fan)})`);
  const pages = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  const names = await Promise.all(pages.map((p) => nameOf(p).catch(() => "")));
  return pages.map((address, i) => ({ address, handle: names[i] || address }));
}

/** The source of a deployed home realm's main file, or "" when there is none. */
export async function getHomeSource(path: string): Promise<string> {
  try {
    return await chainRead((p) => p.getFileContent(`${path}/home.gno`));
  } catch (e) {
    if (isMissingPackage(e)) return "";
    throw e;
  }
}

/** What fan has pledged, and not taken back, to a page's goal. */
export async function pledgeOf(page: string, goalId: number, fan: string): Promise<number> {
  const [held] = await evalJSON(config.hubPath, `PledgeOf(${arg(page)}, ${Math.trunc(goalId)}, ${arg(fan)})`);
  if (typeof held !== "number") throw new Error("unexpected PledgeOf answer");
  return held;
}

/**
 * Whether fan has paid to unlock a page's paid link (hub HasUnlocked). With
 * the link's current secretHash, an unlock paid on an earlier hub counts too,
 * as long as that hub held the very same link (same id and hash): it is the
 * same link the fan paid for, carried over when the page moved.
 */
export async function hasUnlocked(page: string, link: string, fan: string, secretHash?: string): Promise<boolean> {
  const ask = (hubPath: string) => evalJSON(hubPath, `HasUnlocked(${arg(page)}, ${arg(link)}, ${arg(fan)})`).then(([yes]) => yes === true);
  // Every hub is asked at once, so a fan who never paid waits for one round
  // trip, not one per hub version.
  const earlier = secretHash
    ? config.previousHubPaths.map(async (hubPath) => {
        try {
          const [old, paid] = await Promise.all([getHubPageAt(hubPath, page), ask(hubPath)]);
          return paid && !!old?.paidLinks.some((l) => l.id === link && l.secretHash === secretHash);
        } catch (e) {
          if (isMissingPackage(e)) return false;
          throw e;
        }
      })
    : [];
  const answers = await Promise.all([ask(config.hubPath), ...earlier]);
  return answers.some(Boolean);
}

/**
 * Whether a newer version of a package is waiting for gno.land's approver
 * (vm/qpkgmeta_json "pending"). The approver checks a redeploy over a live
 * package once; if it did not enable it, only a resubmission is checked again
 * (gnomcp networks reference, "Parking").
 */
export async function isRedeployPending(path: string): Promise<boolean> {
  const r = await chainRead((p) => p.abciQuery({ path: "vm/qpkgmeta_json", data: new TextEncoder().encode(path), height: 0, prove: false }));
  const raw = r.response?.ResponseBase?.Data;
  if (!raw) return false;
  try {
    const meta = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)))) as { pending?: boolean };
    return meta.pending === true;
  } catch {
    return false;
  }
}

/**
 * The reactions a wallet has made on a page. The hub stores them as a bit set
 * per wallet ("r/<page>/" records, bit i = REACTIONS[i]); hub v2 has no
 * exported read for it, so this evaluates the hub's own lookup read-only.
 */
export async function reactedKinds(page: string, fan: string): Promise<string[]> {
  const [fields, ok] = await evalJSON(config.hubPath, `getRecord("r/" + ${arg(page)} + "/", ${arg(fan)})`);
  if (ok !== true || !Array.isArray(fields) || typeof fields[0] !== "string") return [];
  const bits = Number(fields[0]);
  return REACTIONS.filter((_, i) => (bits & (1 << i)) !== 0).map((r) => r.key);
}

/** One of a page's goals by id (hub GetGoal), or null when there is none. */
export async function getGoal(page: string, id: number, hubPath = config.hubPath): Promise<Goal | null> {
  const [view, ok] = await evalJSON(hubPath, `GetGoal(${arg(page)}, ${Math.max(1, Math.trunc(id))})`);
  return ok === true ? toGoal(view) : null;
}

export type HubTotals = { pages: number; tippedUgnot: number; supports: number; pledgedUgnot: number; wishes: number };

/**
 * Hub-wide totals, summed on chain by a read-only evaluation of the hub's own
 * state (no hub function exports them yet; a query's gas limit bounds how
 * many pages this can sum, so a later hub version should keep running totals).
 * supports counts each wallet once per page it supported.
 */
export async function getHubTotals(): Promise<HubTotals> {
  const expr =
    "func() []int64 { var pages, tipped, supporters, raised, wishes int64; " +
    "st.pages.Iterate(\"\", \"\", func(_ string, v any) bool { p := v.(*page); pages++; tipped += p.tipped; supporters += int64(p.supporters); wishes += int64(p.emaSeq); for _, g := range p.goals { raised += g.raised - g.refunded }; return false }); " +
    "return []int64{pages, tipped, supporters, raised, wishes} }()";
  const [list] = await evalJSON(config.hubPath, expr);
  const n = Array.isArray(list) ? list.map((x) => (typeof x === "number" ? x : Number(x))) : [];
  if (n.length !== 5 || n.some((x) => !Number.isFinite(x))) throw new Error("unexpected hub totals");
  return { pages: n[0], tippedUgnot: n[1], supports: n[2], pledgedUgnot: n[3], wishes: n[4] };
}
