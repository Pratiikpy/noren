import "server-only";

// What every unlock-service route shares: a JSON body of bounded size, rate
// limits, and errors turned into a status and a sentence.
//
// Client identity: a route handler sees no socket address, and the first
// X-Forwarded-For entry is whatever the client wrote. Only the entries our
// own reverse proxies appended can be trusted, so NOREN_TRUSTED_PROXY_HOPS
// says how many there are (the deployment sets it; see .env.example). With
// none trusted, every request shares one generous global limit, and the
// per-page caps in store.ts bound what any client can make the server keep.

import { isIP } from "node:net";

import { ServiceError } from "./errors";

export const MAX_BODY = 16_384;
const WINDOW_MS = 60_000;
/** Requests one client may make per bucket per minute. */
const PER_CLIENT: Record<Bucket, number> = { read: 30, sign: 30, unlock: 30, history: 6 };
/**
 * Requests the whole server takes per bucket per minute, counting only the
 * requests that a client's own limit let through, so one client can spend at
 * most its own share of these.
 */
const GLOBAL: Record<Bucket, number> = { read: 3_000, sign: 1_200, unlock: 1_200, history: 120 };
const hits = new Map<string, { start: number; n: number }>();
let lastPrune = 0;
/** Counters kept at once. Past this, clients not yet counted are refused until the minute turns. */
const MAX_COUNTERS = 50_000;

/**
 * The client address added by our trusted proxies, or null when none is
 * trusted or the entry is not an IP address (a client can write anything into
 * the header; only real addresses become rate-limit keys). An IPv6 client is
 * its /64, because one host can use every address in it.
 */
export function clientOf(xff: string | null, hops: number): string | null {
  if (!xff || hops < 1) return null;
  const chain = xff.split(",").map((s) => s.trim()).filter(Boolean);
  if (chain.length < hops) return null;
  const ip = chain[chain.length - hops].replace(/^\[|\]$/g, "");
  const kind = isIP(ip);
  if (kind === 4) return ip;
  if (kind !== 6) return null;
  return `${expand6(ip).slice(0, 4).join(":")}::/64`;
}

/** The eight groups of an IPv6 address, with "::" filled in. */
function expand6(ip: string): string[] {
  const [head, tail = ""] = ip.split("%")[0].split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const filled = ip.includes("::") ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t] : h;
  return filled.map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""));
}

/** Counts one request; Infinity when the table is full and this key is new (refused). */
function count(key: string, now: number): number {
  const h = hits.get(key);
  if (!h || now - h.start > WINDOW_MS) {
    if (!h && hits.size >= MAX_COUNTERS) return Number.POSITIVE_INFINITY;
    hits.set(key, { start: now, n: 1 });
    return 1;
  }
  return ++h.n;
}

/**
 * Separate budgets, so a flood of one kind never locks people out of
 * another: free reads (history, status, share cards); owners' signed actions
 * (challenges, paid-link storage, alerts); and fans opening a link they paid
 * for, which must keep working whatever else is busy. History is the one
 * costly read (many indexer and chain calls per request), so it has a small
 * budget of its own and cannot use up the reads a buyer's checks need.
 */
export type Bucket = "read" | "sign" | "unlock" | "history";

/** Whether a request from a client (its forwarded-for header) is over its bucket's limits. */
export function overLimit(bucket: Bucket, xff: string | null): boolean {
  const now = Date.now();
  if (now - lastPrune > WINDOW_MS) {
    lastPrune = now;
    for (const [k, v] of hits) if (now - v.start > WINDOW_MS) hits.delete(k);
  }
  const hops = Number(process.env.NOREN_TRUSTED_PROXY_HOPS || "0");
  const ip = clientOf(xff, Number.isFinite(hops) ? hops : 0);
  // The client's own limit first: a refused request does not touch the shared budget.
  if (ip !== null && count(`ip:${bucket}:${ip}`, now) > PER_CLIENT[bucket]) return true;
  return count(`*:${bucket}`, now) > GLOBAL[bucket];
}

/** Clears every counter (tests only). */
export function resetLimits(): void {
  hits.clear();
  lastPrune = 0;
}

/** Reads the body as text, refusing anything over MAX_BODY bytes without buffering it. */
export async function readCapped(req: Request): Promise<string> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY) throw new ServiceError(413, "Request too large.");
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new ServiceError(413, "Request too large.");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Runs a JSON POST: parses a capped body, applies the bucket's rate limits
 * (bucket may depend on the body, for routes with free and signed actions),
 * and turns ServiceErrors into their status and sentence.
 */
export async function handle(req: Request, run: (body: Record<string, unknown>) => unknown, bucket: Bucket | ((body: Record<string, unknown>) => Bucket) = "sign"): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  try {
    let body: unknown;
    try {
      body = JSON.parse(await readCapped(req));
    } catch (e) {
      if (e instanceof ServiceError) throw e;
      throw new ServiceError(400, "Send JSON.");
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ServiceError(400, "Send a JSON object.");
    const b = typeof bucket === "function" ? bucket(body as Record<string, unknown>) : bucket;
    if (overLimit(b, req.headers.get("x-forwarded-for"))) throw new ServiceError(429, "Too many requests. Wait a minute and try again.");
    return Response.json(await run(body as Record<string, unknown>), { headers });
  } catch (e) {
    if (e instanceof ServiceError) return Response.json({ error: e.message }, { status: e.status, headers });
    // The route and the stack, so a failure in production can be traced; never the request body.
    console.error("noren api:", new URL(req.url).pathname, e instanceof Error ? (e.stack ?? e.message) : "unknown error");
    return Response.json({ error: "Something went wrong on the Noren server." }, { status: 500, headers });
  }
}
