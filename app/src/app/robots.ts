import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/config";

/**
 * Everything public may be indexed except Studio (an owner tool) and the API.
 * Share links (/s/) stay crawlable so preview bots can read their card; the
 * page itself asks not to be indexed.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/studio"] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
