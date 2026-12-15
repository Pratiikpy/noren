import { timingSafeEqual } from "node:crypto";

/**
 * One pass of the alerts worker, for hosts without a long-running process
 * (Vercel). A scheduler calls it every few minutes with
 * "Authorization: Bearer <CRON_SECRET>": Vercel Cron sends that header itself,
 * and the repository's scheduled workflow sends it too. A long-running server
 * does not need this route; its worker loop runs on its own.
 */
export const maxDuration = 60;

function authorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return given.length === want.length && timingSafeEqual(given, want);
}

export async function GET(req: Request) {
  const headers = { "cache-control": "no-store" };
  if (!process.env.CRON_SECRET) return Response.json({ error: "Scheduled alerts are not set up on this server." }, { status: 503, headers });
  if (!authorised(req)) return Response.json({ error: "Not allowed." }, { status: 401, headers });
  if (process.env.NOREN_ALERTS === "off" || !process.env.NOREN_UNLOCK_KEY) {
    return Response.json({ ran: false, reason: "Alerts are switched off on this server." }, { headers });
  }
  const { tick } = await import("@/server/alerts-worker");
  const started = Date.now();
  try {
    await tick();
  } catch (e) {
    console.error("noren cron: an alerts pass failed", e instanceof Error ? (e.stack ?? e.message) : "unknown error");
    return Response.json({ ran: false, reason: "The alerts pass failed; the next run tries again." }, { status: 500, headers });
  }
  return Response.json({ ran: true, ms: Date.now() - started }, { headers });
}
