// What a production server must be told before it starts. A missing or empty
// value here does not fail loudly later: an empty site origin is signed into
// every owner and buyer challenge as "", and without trusted proxy hops the
// rate limits cannot tell clients apart. So the server refuses to start
// instead, naming each setting to fix.

import { parseKey } from "./linkcrypto";

type Env = Record<string, string | undefined>;

/** Problems with a production server's settings; empty when it may start. */
export function productionProblems(env: Env): string[] {
  const problems: string[] = [];
  const site = env.NOREN_SITE_ORIGIN ?? "";
  let siteOk = false;
  try {
    const u = new URL(site);
    siteOk = u.protocol === "https:" && u.origin === site;
  } catch {
    siteOk = false;
  }
  if (!siteOk) problems.push("NOREN_SITE_ORIGIN must be the site's https origin, such as https://noren.example (no path, no trailing slash).");
  const hops = Number(env.NOREN_TRUSTED_PROXY_HOPS);
  if (!Number.isInteger(hops) || hops < 1) {
    problems.push("NOREN_TRUSTED_PROXY_HOPS must be the number of reverse proxies in front of the server (usually 1), so rate limits can tell clients apart.");
  }
  const key = env.NOREN_UNLOCK_KEY ?? "";
  if (key && !parseKey(key)) problems.push("NOREN_UNLOCK_KEY must be 32 random bytes in base64 (see .env.example for how to make one).");
  return problems;
}
