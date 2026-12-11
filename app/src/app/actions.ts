"use server";

// Server actions the browser calls after a transaction. The page's chain reads
// are cached for a few seconds (app/[handle]/page-data.ts); after someone tips,
// pledges, hangs a wish or publishes, the page they are looking at must show
// it at once, so its cache entries are expired here (read-your-own-writes).

import { updateTag } from "next/cache";

import { isAddress } from "@/lib/gno";

/** A handle as page routes accept it: a gno.land name or a g1 address. */
const HANDLE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
/** One expiry per tag per few seconds: enough for real use, and no lever to keep the cache empty. */
const MIN_GAP_MS = 3_000;
const MAX_TRACKED = 10_000;
const lastExpired = new Map<string, number>();

/** Expires the cached reads of a page, by its name and its address. */
export async function refreshPage(handle: string, address: string): Promise<void> {
  const tags = [handle, address].filter((h) => typeof h === "string" && (HANDLE.test(h) || isAddress(h))).map((h) => `page:${h}`);
  const now = Date.now();
  if (lastExpired.size > MAX_TRACKED) lastExpired.clear();
  for (const tag of new Set(tags)) {
    if (now - (lastExpired.get(tag) ?? 0) < MIN_GAP_MS) continue;
    lastExpired.set(tag, now);
    updateTag(tag);
  }
}
