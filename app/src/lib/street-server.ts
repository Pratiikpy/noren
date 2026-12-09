import "server-only";

// The Noren street (Discover): every page that chose to be listed, with what
// a card needs. Read from the hub's Street, each page's gno.land name and its
// home realm's content, and the goal of pages that have one. Cached for a
// minute: a new page appears on the street within about a minute.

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

export async function getStreetCards(): Promise<StreetCard[]> {
  "use cache";
  cacheLife({ stale: 30, revalidate: 60, expire: 3600 });
  const street = await getWholeStreet();
  return mapLimit(street, 8, async (p) => {
    const name = await nameOf(p.owner).catch(() => "");
    const handle = name || p.owner;
    const home = await getHomeStatus(homePath(handle)).catch(() => ({ kind: "none" as const }));
    const fields = home.kind === "noren" ? home.fields : null;
    let goalPct: number | null = null;
    if (p.hasGoal) {
      const g = (await getHubPage(p.owner).catch(() => null))?.goal;
      if (g && (g.status === "open" || g.status === "succeeded") && g.targetUgnot > 0) {
        goalPct = Math.min(100, Math.round((g.raisedUgnot / g.targetUgnot) * 100));
      }
    }
    return {
      address: p.owner,
      handle,
      name: fields?.name || (name || `${p.owner.slice(0, 8)}…${p.owner.slice(-4)}`),
      bio: fields?.bio ?? "",
      avatar: fields?.avatar ?? "",
      theme: fields?.theme || "sakura",
      unit: p.unit,
      supporters: p.supporters,
      tippedUgnot: p.tippedUgnot,
      reactions: p.reactions,
      openedAt: p.openedAt,
      goalPct,
    };
  });
}
