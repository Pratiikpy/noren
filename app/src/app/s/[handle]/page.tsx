import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { ErrorView } from "@/components/ErrorView";
import { resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";
import { isAddress, isNymName } from "@/lib/gno";

// The share link (F18): /s/<name>. Link previews read this page's card, and
// people are sent straight on to the page on Noren, where tipping takes one
// tap in Adena (gnoweb's own buttons open developer call forms). It answers
// 200 with a refresh rather than a redirect, so preview bots stay and read the card.

type Props = { params: Promise<{ handle: string }> };

function handleOf(raw: string): string | null {
  let h: string;
  try {
    h = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return isAddress(h) || isNymName(h) || /^[a-z][a-z0-9_-]{2,63}$/.test(h) ? h : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await connection();
  const handle = handleOf((await params).handle);
  if (!handle) return { title: "Page not found", robots: { index: false } };
  let page: Awaited<ReturnType<typeof resolvePage>>;
  try {
    page = await resolvePage(handle);
  } catch {
    return { title: "Temporarily unavailable", robots: { index: false } };
  }
  if (!page) return { title: "Page not found", robots: { index: false } };
  const name = page.fields?.name || page.name || handle;
  const description = page.fields?.bio || `${name} on gno.land, made with Noren.`;
  const target = `/${page.name || page.address}`;
  return {
    title: name,
    description,
    alternates: { canonical: target },
    openGraph: { title: `${name} · on gno.land`, description, url: target, siteName: "Noren 暖簾", type: "profile" },
    twitter: { card: "summary_large_image", title: `${name} · on gno.land`, description },
    robots: { index: false },
  };
}

export default async function SharePage({ params }: Props) {
  await connection();
  const handle = handleOf((await params).handle);
  if (!handle) notFound();
  // Only a confirmed "no page" is a 404; a failed read says gno.land is not answering.
  let page: Awaited<ReturnType<typeof resolvePage>>;
  try {
    page = await resolvePage(handle);
  } catch {
    return <ErrorView what="this page" gnowebPath={`/u/${handle}`} />;
  }
  if (!page) notFound();
  const target = `/${page.name || page.address}`;
  const gnoweb = `${config.gnowebUrl}/u/${handle}`;
  return (
    <main className="view on" id="main" tabIndex={-1}>
      {/* React hoists this into <head>: people go straight on; preview bots stay and read the card. */}
      <meta httpEquiv="refresh" content={`0;url=${target}`} />
      <section className="stage">
        <div className="in" style={{ textAlign: "center", padding: "60px 16px" }}>
          <p className="P">Opening the page…</p>
          <p><a className="btn b-shu" href={target}>Open the page</a></p>
          <p className="hint"><a href={gnoweb}>See it on gno.land</a></p>
        </div>
      </section>
    </main>
  );
}
