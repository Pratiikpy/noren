// Reads from the chain over RPC with the official gno-js-client. Works on the
// server and in the browser. The chain is the source of truth (ADR-5): pages,
// money and supporters are read here, never from a Noren database.

import type { GnoJSONRPCProvider } from "@gnolang/gno-js-client";

import { config } from "./config";
import { isAddress, isNymName, REACTIONS } from "./gno";
import { homePath } from "./home-source";
import { results, type Decoded, type TypedValue } from "./typed";
import { toEma, toGoal, toHubPage, toStreetPage, type Ema, type Goal, type HubPage, type StreetPage } from "./views";

let providerPromise: Promise<GnoJSONRPCProvider> | null = null;

export function provider(): Promise<GnoJSONRPCProvider> {
  if (!providerPromise) {
    // The client library (protobuf and crypto) loads on the first chain read,
    // so a page that never reads the chain from the browser never downloads it.
    providerPromise = import("@gnolang/gno-js-client").then(({ GnoJSONRPCProvider }) => GnoJSONRPCProvider.create(config.rpcUrl)).catch((e: unknown) => {
      providerPromise = null;
      throw e;
    });
  }
  return providerPromise;
}

/** A Go string literal for a qeval expression; only safe characters are allowed. */
function arg(s: string): string {
  if (!/^[a-z0-9_.\-]*$/i.test(s)) throw new Error("invalid argument");
  return `"${s}"`;
}

async function evalJSON(pkg: string, expr: string): Promise<Decoded[]> {
  const p = await provider();
  const raw = await p.evaluateExpressionJSON(pkg, expr);
  return results(raw as unknown as { results?: TypedValue[] });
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
  for (const hubPath of config.previousHubPaths) {
    try {
      const page = await getHubPageAt(hubPath, owner);
      if (page) return { hubPath, page };
    } catch (e) {
      if (!isMissingPackage(e)) throw e;
    }
  }
  return null;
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
  return { pages: Array.isArray(list) ? list.map(toStreetPage) : [], next: typeof next === "number" ? next : 0 };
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
const NAME_CACHE_MAX = 5_000;
const names = new Map<string, { at: number; name: Promise<string> }>();

export function nameOf(addr: string): Promise<string> {
  const hit = names.get(addr);
  if (hit && Date.now() - hit.at < NAME_TTL_MS) return hit.name;
  const name = evalJSON(config.hubPath, `NameOf(${arg(addr)})`).then(([n]) => (typeof n === "string" ? n : ""));
  if (names.size >= NAME_CACHE_MAX) names.delete(names.keys().next().value as string);
  names.set(addr, { at: Date.now(), name });
  name.catch(() => names.delete(addr));
  return name;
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
    const r = await evalJSON(path, "pg.Fields()").catch((e: unknown) => {
      if (isMissingPackage(e)) throw e;
      return evalJSON(path, "Fields()");
    });
    const [name, bio, avatar, theme, links, social, layout] = r.map((v) => (typeof v === "string" ? v : ""));
    // Hidden blocks live in the home realm itself (ADR-34); older templates have none.
    const hidden = await evalJSON(path, "hide").then(([h]) => (typeof h === "string" ? h : "")).catch(() => "");
    return { kind: "noren", fields: { name, bio, avatar, theme, links, social: social ?? "", layout: layout ?? "", hidden } };
  } catch (e) {
    if (isMissingPackage(e)) return { kind: "none" };
    if (/not declared|undefined/i.test(e instanceof Error ? e.message : String(e))) return { kind: "other" };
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
  const [statuses, hub] = await Promise.all([Promise.all(candidates.map((c) => getHomeStatus(c))), getHubPage(address)]);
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
  const p = await provider();
  return Number(await p.getBlockNumber());
}

export async function balanceUgnot(address: string): Promise<number> {
  const p = await provider();
  return Number(await p.getBalance(address, "ugnot"));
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
    return await (await provider()).getFileContent(`${path}/home.gno`);
  } catch (e) {
    if (isMissingPackage(e)) return "";
    throw e;
  }
}

/** What fan has pledged, and not taken back, to a page's goal. */
export async function pledgeOf(page: string, goalId: number, fan: string): Promise<number> {
  const [held] = await evalJSON(config.hubPath, `PledgeOf(${arg(page)}, ${Math.trunc(goalId)}, ${arg(fan)})`);
  return typeof held === "number" ? held : 0;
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
  const p = await provider();
  const r = await p.abciQuery({ path: "vm/qpkgmeta_json", data: new TextEncoder().encode(path), height: 0, prove: false });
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
    "st.pages.Iterate(\"\", \"\", func(_ string, v any) bool { p := v.(*page); pages++; tipped += p.tipped; supporters += int64(p.supporters); wishes += int64(p.emaSeq); for _, g := range p.goals { raised += g.raised }; return false }); " +
    "return []int64{pages, tipped, supporters, raised, wishes} }()";
  const [list] = await evalJSON(config.hubPath, expr);
  const n = Array.isArray(list) ? list.map((x) => (typeof x === "number" ? x : Number(x))) : [];
  if (n.length !== 5 || n.some((x) => !Number.isFinite(x))) throw new Error("unexpected hub totals");
  return { pages: n[0], tippedUgnot: n[1], supports: n[2], pledgedUgnot: n[3], wishes: n[4] };
}
