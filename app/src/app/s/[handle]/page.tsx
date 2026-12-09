import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";
import { isAddress, isNymName } from "@/lib/gno";

// The share link (F18): /s/<name>. Link previews read this page's card, and
// people are sent straight on to the page's home on gno.land, gno.land/u/<name>.
// It answers 200 with a refresh rather than a redirect, because a redirect
// would send preview bots to gnoweb, whose preview is the generic logo.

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
  const page = handle ? await resolvePage(handle).catch(() => null) : null;
  if (!handle || !page) return { title: "Page not found", robots: { index: false } };
  const name = page.fields?.name || page.name || handle;
  const description = page.fields?.bio || `${name} on gno.land, made with Noren.`;
  const target = `${config.gnowebUrl}/u/${handle}`;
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
  if (!handle || !(await resolvePage(handle).catch(() => null))) notFound();
  const target = `${config.gnowebUrl}/u/${handle}`;
  return (
    <main className="view on">
      {/* React hoists this into <head>: people go straight on; preview bots stay and read the card. */}
      <meta httpEquiv="refresh" content={`0;url=${target}`} />
      <section className="stage">
        <div className="in" style={{ textAlign: "center", padding: "60px 16px" }}>
          <p className="P">Opening the page on gno.land…</p>
          <p><a className="btn b-shu" href={target}>Go to {target.replace(/^https?:\/\//, "")}</a></p>
        </div>
      </section>
    </main>
  );
}
