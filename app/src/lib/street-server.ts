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
  /** The name or home content could not be read this time; the card shows what the hub knows. */
  partial?: boolean;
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

/** The name shown for a page with no name and no home content. */
export function unnamed(owner: string): string {
  return `Page ${owner.slice(0, 6)}…${owner.slice(-4)}`;
}

/**
 * A page's name and home content, cached per page: they change rarely. A failed
 * read throws, so it is never cached; the caller draws that card from the hub alone.
 * Homes are looked up as on the page itself: the name's home, then the address's.
 */
async function cardDetails(owner: string): Promise<CardDetails> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86_400 });
  const name = await nameOf(owner);
  const handle = name || owner;
  let fields: CardDetails | null = null;
  for (const path of name ? [homePath(name), homePath(owner)] : [homePath(owner)]) {
    const home = await getHomeStatus(path);
    if (home.kind === "noren") {
      fields = { handle, name: home.fields.name, bio: home.fields.bio, avatar: home.fields.avatar, theme: home.fields.theme };
      break;
    }
  }
  return {
    handle,
    name: fields?.name || name || unnamed(owner),
    bio: fields?.bio ?? "",
    avatar: fields?.avatar ?? "",
    theme: fields?.theme || "sakura",
  };
}

/** Share of a page's open goal reached, cached per page for a minute. */
async function goalShare(owner: string): Promise<number | null> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
  const g = (await getHubPage(owner))?.goal;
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
    const [d, goalPct] = await Promise.all([
      cardDetails(p.owner).then(
        (x) => ({ ...x, partial: false }),
        () => ({ handle: p.owner, name: unnamed(p.owner), bio: "", avatar: "", theme: "sakura", partial: true }),
      ),
      p.hasGoal ? goalShare(p.owner).catch(() => null) : Promise.resolve(null),
    ]);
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
