import type { MetadataRoute } from "next";
import { connection } from "next/server";

import { siteUrl } from "@/lib/config";
import { getStreetCards } from "@/lib/street-server";

/**
 * The public pages: home, the street, and every listed page by its gno.land
 * name. Built from the cached street, so a crawl costs no extra chain reads; a
 * failed read is an error (crawlers retry), never a sitemap with no pages.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request from the cached street, never while building.
  await connection();
  const site = siteUrl();
  const cards = await getStreetCards();
  const named = cards.filter((c) => !c.partial && !c.handle.startsWith("g1"));
  return [
    { url: `${site}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${site}/discover`, changeFrequency: "hourly", priority: 0.8 },
    ...named.map((c) => ({ url: `${site}/${c.handle}`, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
