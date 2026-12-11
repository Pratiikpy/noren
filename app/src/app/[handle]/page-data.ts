// Everything a page shows, read from the chain and kept for a few seconds so a
// busy page does not cost dozens of RPC reads per visit (PERF-5). Kept only
// when every read succeeded: a page whose wall or seals could not be read is
// never cached that way, and the route reads it again on its own, showing
// what is missing. A transaction expires the entries at once (app/actions.ts).

import { cacheLife, cacheTag } from "next/cache";

import { chainHeight, getEma, getPreviousHubPages, getSeals, nameOf, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";

/** The newest pages a wallet supported; the full list is in its Studio and on gnoweb. */
export const MAX_SEALS = 24;

export type PageData = {
  page: NonNullable<Awaited<ReturnType<typeof resolvePage>>> | null;
  ema: Awaited<ReturnType<typeof getEma>>;
  height: number;
  seals: Awaited<ReturnType<typeof getSeals>>;
  previous: Awaited<ReturnType<typeof getPreviousHubPages>>;
  names: Record<string, string>;
};

/** Every read for one page; throws if any of them fails, so nothing partial is kept. */
export async function readPageData(handle: string): Promise<PageData> {
  const page = await resolvePage(handle);
  if (!page) return { page: null, ema: [], height: 0, seals: [], previous: [], names: {} };
  const [ema, height, seals, previous] = await Promise.all([
    page.hub ? getEma(page.address, 30) : Promise.resolve([]),
    page.hub?.height || chainHeight(),
    getSeals(page.address).then((list) => list.slice(-MAX_SEALS)),
    config.previousHubPaths.length ? getPreviousHubPages(page.address) : Promise.resolve([]),
  ]);
  const visible = ema.filter((e) => !e.hidden);
  const wallets = [...new Set([...(page.hub?.recent ?? []).map((r) => r.fan), ...visible.map((e) => e.fan)])];
  const names = Object.fromEntries((await Promise.all(wallets.map(async (a) => [a, await nameOf(a)] as const))).filter(([, n]) => n));
  return { page, ema, height, seals, previous, names };
}

/** readPageData, kept for 15 s under the page's name and address tags. */
export async function cachedPageData(handle: string): Promise<PageData> {
  "use cache";
  cacheLife({ stale: 5, revalidate: 15, expire: 300 });
  cacheTag(`page:${handle}`);
  const data = await readPageData(handle);
  if (data.page) {
    cacheTag(`page:${data.page.address}`);
    if (data.page.name) cacheTag(`page:${data.page.name}`);
  }
  return data;
}
