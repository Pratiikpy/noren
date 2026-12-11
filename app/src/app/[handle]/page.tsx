import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { ErrorView } from "@/components/ErrorView";
import { LivePage } from "@/components/LivePage";
import { goalStillHolds } from "@/lib/carry";
import { chainHeight, getEma, getPreviousHubPages, getSeals, nameOf, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";

/** One chain lookup per request, shared by the metadata and the page. */
const resolveOnce = cache(resolvePage);

/** The newest pages a wallet supported; the full list is in its Studio and on gnoweb. */
const MAX_SEALS = 24;

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // A page is always read fresh from the chain, per request.
  await connection();
  const { handle } = await params;
  let page: Awaited<ReturnType<typeof resolvePage>>;
  try {
    page = await resolveOnce(decodeURIComponent(handle));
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
  let page: Awaited<ReturnType<typeof resolvePage>>;
  try {
    page = await resolveOnce(decodeURIComponent(handle));
  } catch {
    // gno.land did not answer: say so, with a way to try again and a way to the page on gno.land.
    return <ErrorView what="this page" gnowebPath={`/u/${decodeURIComponent(handle)}`} />;
  }
  if (!page) notFound();
  // The page itself is the only read that may fail the render; the wall, the
  // seals and the earlier hubs are extras, each shown as missing if its read fails.
  const [emaRead, height, sealsRead, previous] = await Promise.all([
    page.hub ? getEma(page.address, 30).then((list) => ({ ok: true as const, list }), () => ({ ok: false as const, list: [] })) : Promise.resolve({ ok: true as const, list: [] }),
    page.hub?.height || chainHeight().catch(() => 0),
    getSeals(page.address).then((list) => ({ ok: true as const, list: list.slice(-MAX_SEALS) }), () => ({ ok: false as const, list: [] })),
    // A page on an earlier hub (ADR-28): not moved yet, or with a goal that settles there.
    config.previousHubPaths.length ? getPreviousHubPages(page.address).then((list) => ({ ok: true as const, list }), () => ({ ok: false as const, list: [] })) : Promise.resolve({ ok: true as const, list: [] }),
  ]);
  // Wishes the owner hid never leave the server; the owner reads them in the browser.
  const ema = emaRead.list.filter((e) => !e.hidden);
  const settling = previous.list.find((p) => p.page.goal && goalStillHolds(p.page.goal));
  const notMoved = !page.hub ? previous.list[0] : undefined;
  const source = settling ?? notMoved;
  const earlier = source
    ? { hubPath: source.hubPath, moved: !!page.hub, goalTitle: settling?.page.goal?.title ?? "" }
    : null;
  // Show supporters and wish-hangers by their gno.land names, as gnoweb does.
  const wallets = [...new Set([...(page.hub?.recent ?? []).map((r) => r.fan), ...ema.map((e) => e.fan)])];
  const names = Object.fromEntries(
    (await Promise.all(wallets.map(async (a) => [a, await nameOf(a).catch(() => "")] as const))).filter(([, n]) => n),
  );
  const ns = page.homePath.replace(/^gno\.land\/r\//, "").replace(/\/home$/, "");
  const unread = [!emaRead.ok && "the ema wall", !sealsRead.ok && "the seals", !previous.ok && "earlier Noren hubs"].filter((x): x is string => !!x);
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
          seals: sealsRead.list,
          names,
          height,
          blockSeconds: config.blockSeconds,
        }}
        hasHome={!!page.fields}
        earlier={earlier}
        unread={unread}
      />
    </main>
  );
}
