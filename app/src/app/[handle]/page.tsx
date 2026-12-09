import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { LivePage } from "@/components/LivePage";
import { chainHeight, getEma, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // A page is always read fresh from the chain, per request.
  await connection();
  const { handle } = await params;
  const page = await resolvePage(decodeURIComponent(handle)).catch(() => null);
  if (!page) return { title: "Page not found" };
  const name = page.fields?.name || (handle.startsWith("g1") ? `${handle.slice(0, 8)}…${handle.slice(-4)}` : handle);
  return { title: name, description: page.fields?.bio || `${name} on Noren, a little page on gno.land.` };
}

export default async function HandlePage({ params }: Props) {
  await connection();
  const { handle } = await params;
  const page = await resolvePage(decodeURIComponent(handle));
  if (!page) notFound();
  const [ema, height] = await Promise.all([page.hub ? getEma(page.address, 30) : Promise.resolve([]), chainHeight()]);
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
          address: page.address,
          handle: ns,
          hub: page.hub,
          ema,
          height,
          blockSeconds: config.blockSeconds,
        }}
        hasHome={!!page.fields}
      />
    </main>
  );
}
