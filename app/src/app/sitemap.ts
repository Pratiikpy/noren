import type { MetadataRoute } from "next";

import { getWholeStreet, nameOf } from "@/lib/chain";

/** The public pages: home, the street, and every page that chose to be listed on it. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const listed = await getWholeStreet().catch(() => []);
  const handles = await Promise.all(listed.map(async (p) => (await nameOf(p.owner).catch(() => "")) || p.owner));
  return [
    { url: `${site}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${site}/discover`, changeFrequency: "hourly", priority: 0.8 },
    ...handles.map((h) => ({ url: `${site}/${h}`, changeFrequency: "daily" as const, priority: 0.6 })),
  ];
}
