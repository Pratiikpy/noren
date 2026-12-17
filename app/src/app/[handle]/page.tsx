import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { ErrorView } from "@/components/ErrorView";
import { LivePage } from "@/components/LivePage";
import { goalStillHolds } from "@/lib/carry";
import { chainHeight, getEma, getPreviousHubPages, getSeals, isRedeployPending, nameOf, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";
import { deliverableLinks } from "@/server/unlock";

import { cachedPageData, MAX_SEALS, type PageData } from "./page-data";

/** One chain lookup per request, shared by the metadata and the page, when the cached reads fail. */
const resolveOnce = cache(resolvePage);

type Props = { params: Promise<{ handle: string }> };

/**
 * The page's data: from the short shared cache when every read succeeds there,
 * otherwise read again here with each extra isolated, so a failed wall or seals
 * read shows as missing (unread) instead of failing the page. Throws only when
 * the page itself cannot be read.
 */
async function pageData(handle: string): Promise<PageData & { unread: string[] }> {
  try {
    return { ...(await cachedPageData(handle)), unread: [] };
  } catch {
    /* fall through to the uncached, failure-isolating reads */
  }
  const page = await resolveOnce(handle);
  if (!page) return { page: null, ema: [], height: 0, seals: [], previous: [], names: {}, unread: [] };
  const [emaRead, height, sealsRead, previous] = await Promise.all([
    page.hub ? getEma(page.address, 30).then((list) => ({ ok: true as const, list }), () => ({ ok: false as const, list: [] })) : Promise.resolve({ ok: true as const, list: [] }),
    page.hub?.height || chainHeight().catch(() => 0),
    getSeals(page.address).then((list) => ({ ok: true as const, list: list.slice(-MAX_SEALS) }), () => ({ ok: false as const, list: [] })),
    // A page on an earlier hub (ADR-28): not moved yet, or with a goal that settles there.
    config.previousHubPaths.length ? getPreviousHubPages(page.address).then((list) => ({ ok: true as const, list }), () => ({ ok: false as const, list: [] })) : Promise.resolve({ ok: true as const, list: [] }),
  ]);
  const visible = emaRead.list.filter((e) => !e.hidden);
  const wallets = [...new Set([...(page.hub?.recent ?? []).map((r) => r.fan), ...visible.map((e) => e.fan)])];
  const names = Object.fromEntries(
    (await Promise.all(wallets.map(async (a) => [a, await nameOf(a).catch(() => "")] as const))).filter(([, n]) => n),
  );
  const unread = [!emaRead.ok && "the ema wall", !sealsRead.ok && "the seals", !previous.ok && "earlier Noren hubs"].filter((x): x is string => !!x);
  return { page, ema: emaRead.list, height, seals: sealsRead.list, previous: previous.list, names, unread };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // A page is read from the chain per request (through a cache of a few seconds).
  await connection();
  const { handle } = await params;
  let page: PageData["page"];
  try {
    page = (await pageData(decodeURIComponent(handle))).page;
  } catch {
    // A failed read is not a missing page: say so, and keep it out of search results.
    return { title: "Temporarily unavailable", robots: { index: false, follow: false } };
  }
  if (!page) return { title: "Page not found", robots: { index: false, follow: false } };
  const name = page.fields?.name || (handle.startsWith("g1") ? `${handle.slice(0, 8)}…${handle.slice(-4)}` : handle);
  // A page whose name already carries the brand (Noren's own) is not titled twice.
  const title = /Noren\s*暖簾/.test(name) ? { absolute: name } : name;
  const description = page.fields?.bio || `${name} on Noren, a little page on gno.land.`;
  // One address per page: a named page's /g1… address points search engines at its name.
  const canonical = `/${page.name || page.address}`;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { url: canonical, type: "profile", siteName: "Noren", title: name, description },
  };
}

export default async function HandlePage({ params }: Props) {
  await connection();
  const { handle } = await params;
  let data: PageData & { unread: string[] };
  try {
    data = await pageData(decodeURIComponent(handle));
  } catch {
    // gno.land did not answer: say so, with a way to try again and a way to the page on gno.land.
    return <ErrorView what="this page" gnowebPath={`/u/${decodeURIComponent(handle)}`} />;
  }
  const { page, height, seals, previous, names, unread } = data;
  if (!page) notFound();
  // Wishes the owner hid never leave the server; the owner reads them in the browser.
  const ema = data.ema.filter((e) => !e.hidden);
  const settling = previous.find((p) => p.page.goal && goalStillHolds(p.page.goal));
  const notMoved = !page.hub ? previous[0] : undefined;
  const source = settling ?? notMoved;
  const earlier = source
    ? { hubPath: source.hubPath, moved: !!page.hub, goalTitle: settling?.page.goal?.title ?? "" }
    : null;
  const ns = page.homePath.replace(/^gno\.land\/r\//, "").replace(/\/home$/, "");
  // Paid links this server holds no address for are shown as not available, so nobody pays for one.
  // If the store can't be read, nothing is marked: the unlock sheet asks the server again before anyone pays.
  let unavailable: string[] = [];
  try {
    const deliverable = new Set(await deliverableLinks(page.address, page.hub?.paidLinks ?? []));
    unavailable = (page.hub?.paidLinks ?? []).filter((l) => !deliverable.has(l.id)).map((l) => l.id);
  } catch (e) {
    console.error("noren page: paid-link store unreadable", e);
  }
  // A new page realm waits for gno.land's approver (mainnet's gpas.gno.land) before it is live.
  const reviewPath = !page.fields && (await isRedeployPending(page.homePath).catch(() => false)) ? page.homePath : null;
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <LivePage
        initial={{
          name: page.fields?.name || (ns.startsWith("g1") ? `${ns.slice(0, 8)}…${ns.slice(-4)}` : ns),
          bio: page.fields?.bio ?? "",
          avatar: page.fields?.avatar ?? "",
          theme: page.fields?.theme || "sakura",
          links: page.fields?.links ?? "",
          social: page.fields?.social ?? "",
          layout: page.fields?.layout ?? "",
          hidden: page.fields?.hidden ?? "",
          address: page.address,
          handle: ns,
          hub: page.hub,
          ema,
          seals,
          names,
          height,
          blockSeconds: config.blockSeconds,
        }}
        hasHome={!!page.fields}
        reviewPath={reviewPath}
        earlier={earlier}
        unread={unread}
        unavailable={unavailable}
      />
    </main>
  );
}
