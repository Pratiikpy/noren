import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { LivePage } from "@/components/LivePage";
import { goalStillHolds } from "@/lib/carry";
import { chainHeight, getEma, getPreviousHubPage, getSeals, nameOf, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";

/** One chain lookup per request, shared by the metadata and the page. */
const resolveOnce = cache(resolvePage);

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // A page is always read fresh from the chain, per request.
  await connection();
  const { handle } = await params;
  const page = await resolveOnce(decodeURIComponent(handle)).catch(() => null);
  if (!page) return { title: "Page not found" };
  const name = page.fields?.name || (handle.startsWith("g1") ? `${handle.slice(0, 8)}…${handle.slice(-4)}` : handle);
  // A page whose name already carries the brand (Noren's own) is not titled twice.
  const title = /Noren\s*暖簾/.test(name) ? { absolute: name } : name;
  return { title, description: page.fields?.bio || `${name} on Noren, a little page on gno.land.` };
}

export default async function HandlePage({ params }: Props) {
  await connection();
  const { handle } = await params;
  const page = await resolveOnce(decodeURIComponent(handle));
  if (!page) notFound();
  const [ema, height, seals, previous] = await Promise.all([
    page.hub ? getEma(page.address, 30) : Promise.resolve([]),
    chainHeight(),
    getSeals(page.address),
    // A page on an earlier hub (ADR-28): not moved yet, or with a goal that settles there.
    config.previousHubPaths.length ? getPreviousHubPage(page.address).catch(() => null) : Promise.resolve(null),
  ]);
  const earlier = previous && (!page.hub || (previous.page.goal && goalStillHolds(previous.page.goal)))
    ? { hubPath: previous.hubPath, moved: !!page.hub, goalTitle: previous.page.goal && goalStillHolds(previous.page.goal) ? previous.page.goal.title : "" }
    : null;
  // Show supporters and wish-hangers by their gno.land names, as gnoweb does.
  const wallets = [...new Set([...(page.hub?.recent ?? []).map((r) => r.fan), ...ema.map((e) => e.fan)])];
  const names = Object.fromEntries(
    (await Promise.all(wallets.map(async (a) => [a, await nameOf(a).catch(() => "")] as const))).filter(([, n]) => n),
  );
  const ns = page.homePath.replace(/^gno\.land\/r\//, "").replace(/\/home$/, "");
  return (
    <main className="view on">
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
        earlier={earlier}
      />
    </main>
  );
}
