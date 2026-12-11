// A production build bakes NEXT_PUBLIC_SITE_URL into the sitemap, robots.txt,
// canonical links and every share card. Without it they would all point at
// localhost, so the build stops here. A local test build can opt out with
// NOREN_LOCAL_BUILD=1.
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
if (process.env.NOREN_LOCAL_BUILD !== "1" && !/^https:\/\/[^/]+/.test(site)) {
  console.error("NEXT_PUBLIC_SITE_URL must be the site's https origin (for example https://noren.example) for a production build. Set NOREN_LOCAL_BUILD=1 for a local test build.");
  process.exit(1);
}
