import "server-only";

// The Noren street (Discover): every page that chose to be listed, with what
// a card needs. The hub's Street (counts, listing) is read every minute, so a
// new page appears within about a minute. What changes rarely, a page's
// gno.land name and home content, is cached per page for ten minutes, and a
// goal is read only for pages that have one, so a refresh costs one Street
// read per 50 pages plus the pages whose details expired (ADR-32).

import { cacheLife } from "next/cache";

import { getHomeStatus, getHubPage, getWholeStreet, nameOf } from "./chain";
import { homePath } from "./home-source";

export type StreetCard = {
  address: string;
  /** What follows the site's / and gno.land's /u/: the name, or the address. */
  handle: string;
  name: string;
  bio: string;
  avatar: string;
  theme: string;
  unit: string;
  supporters: number;
  tippedUgnot: number;
  reactions: number;
  openedAt: number;
  /** Share of the current open goal reached, 0–100, or null with no open goal. */
  goalPct: number | null;
};

/** Runs fn over items, at most limit at a time. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

type CardDetails = { handle: string; name: string; bio: string; avatar: string; theme: string };

/** A page's name and home content, cached per page: they change rarely. */
async function cardDetails(owner: string): Promise<CardDetails> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86_400 });
  const name = await nameOf(owner).catch(() => "");
  const handle = name || owner;
  const home = await getHomeStatus(homePath(handle)).catch(() => ({ kind: "none" as const }));
  const fields = home.kind === "noren" ? home.fields : null;
  return {
    handle,
    name: fields?.name || (name || `${owner.slice(0, 8)}…${owner.slice(-4)}`),
    bio: fields?.bio ?? "",
    avatar: fields?.avatar ?? "",
    theme: fields?.theme || "sakura",
  };
}

/** Share of a page's open goal reached, cached per page for a minute. */
async function goalShare(owner: string): Promise<number | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
  const g = (await getHubPage(owner).catch(() => null))?.goal;
  if (g && (g.status === "open" || g.status === "succeeded") && g.targetUgnot > 0) {
    return Math.min(100, Math.round((g.raisedUgnot / g.targetUgnot) * 100));
  }
  return null;
}

export async function getStreetCards(): Promise<StreetCard[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
  const street = await getWholeStreet();
  return mapLimit(street, 8, async (p) => {
    const [d, goalPct] = await Promise.all([cardDetails(p.owner), p.hasGoal ? goalShare(p.owner) : Promise.resolve(null)]);
    return {
      address: p.owner,
      ...d,
      unit: p.unit,
      supporters: p.supporters,
      tippedUgnot: p.tippedUgnot,
      reactions: p.reactions,
      openedAt: p.openedAt,
      goalPct,
    };
  });
}
