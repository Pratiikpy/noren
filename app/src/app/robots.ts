import type { MetadataRoute } from "next";

/** Everything public may be indexed except Studio (an owner tool), share redirects and the API. */
export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/studio", "/s/"] }],
    sitemap: `${site.replace(/\/$/, "")}/sitemap.xml`,
  };
}
