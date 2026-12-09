"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { config } from "@/lib/config";
import { useWallet } from "@/lib/use-wallet";

import { PageCard, type PageCardData } from "./PageCard";
import { Icon } from "./Sprite";
import { TipSheet } from "./TipSheet";

/**
 * A page as its visitors use it. The card is read from the chain on the
 * server; after a fan acts, the page is read again so the new supporter,
 * seal and totals come from the chain, not from a local guess.
 */
export function LivePage({ initial, hasHome }: { initial: PageCardData; hasHome: boolean }) {
  const router = useRouter();
  const wallet = useWallet();
  const [sheet, setSheet] = useState<"tip" | null>(null);
  const gnoweb = `${config.gnowebUrl}/u/${initial.handle}`;
  const hub = initial.hub;

  return (
    <section className="stage public">
      <div className="in">
        <article className="pubcard" aria-label={`${initial.name}'s page`}>
          <PageCard data={initial} actions={hub ? { onTip: () => setSheet("tip") } : {}} live />
        </article>
        <div className="ctl">
          <a className="btn sm" href={gnoweb} target="_blank" rel="noopener noreferrer"><Icon name="home" /> See it on gno.land ↗</a>
          <Link className="btn b-shu sm" href="/make">Make your own page</Link>
        </div>
        {!hasHome && (
          <p className="hint" style={{ textAlign: "center" }}>This wallet uses the Noren hub but has no home page yet, so gno.land shows only its tips.</p>
        )}
      </div>
      {sheet === "tip" && hub && (
        <TipSheet hub={hub} name={initial.name} wallet={wallet} onClose={() => setSheet(null)} onTipped={() => router.refresh()} />
      )}
    </section>
  );
}
