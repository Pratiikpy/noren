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

import { ServiceError } from "./errors";

export const MAX_BODY = 16_384;
const WINDOW_MS = 60_000;
const PER_CLIENT = 30;
const GLOBAL = 600;
const hits = new Map<string, { start: number; n: number }>();
let lastPrune = 0;

/** The client address added by our trusted proxies, or null when none is trusted. */
export function clientOf(xff: string | null, hops: number): string | null {
  if (!xff || hops < 1) return null;
  const chain = xff.split(",").map((s) => s.trim()).filter(Boolean);
  return chain.length >= hops ? chain[chain.length - hops] : null;
}

function count(key: string, now: number): number {
  const h = hits.get(key);
  if (!h || now - h.start > WINDOW_MS) {
    hits.set(key, { start: now, n: 1 });
    return 1;
  }
  return ++h.n;
}

/**
 * Separate budgets, so a flood of free reads (history, status, share cards)
 * can never lock owners and fans out of the signed actions, or the reverse.
 */
export type Bucket = "read" | "sign";

/** Whether a request from a client (its forwarded-for header) is over its bucket's limits. */
export function overLimit(bucket: Bucket, xff: string | null): boolean {
  const now = Date.now();
  if (now - lastPrune > WINDOW_MS) {
    lastPrune = now;
    for (const [k, v] of hits) if (now - v.start > WINDOW_MS) hits.delete(k);
  }
  if (count(`*:${bucket}`, now) > GLOBAL) return true;
  const hops = Number(process.env.NOREN_TRUSTED_PROXY_HOPS ?? "0");
  const ip = clientOf(xff, Number.isFinite(hops) ? hops : 0);
  return ip !== null && count(`ip:${bucket}:${ip}`, now) > PER_CLIENT;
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
    console.error("unlock service:", e instanceof Error ? e.message : "unknown error");
    return Response.json({ error: "Something went wrong on the Noren server." }, { status: 500, headers });
  }
}
