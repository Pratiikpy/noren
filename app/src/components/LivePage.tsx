"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { config } from "@/lib/config";
import { useWallet } from "@/lib/use-wallet";

import { PageCard, type PageCardData } from "./PageCard";
import { Icon } from "./Sprite";
import { PledgeSheet } from "./pay/PledgeSheet";
import { RefundSheet } from "./pay/RefundSheet";
import { TipSheet } from "./pay/TipSheet";

/**
 * A page as its visitors use it. The card is read from the chain on the
 * server; after a fan acts, the page is read again so the new supporter,
 * seal and totals come from the chain, not from a local guess.
 */
export function LivePage({ initial, hasHome }: { initial: PageCardData; hasHome: boolean }) {
  const router = useRouter();
  const wallet = useWallet();
  const [sheet, setSheet] = useState<"tip" | "pledge" | "refund" | null>(null);
  const gnoweb = `${config.gnowebUrl}/u/${initial.handle}`;
  const hub = initial.hub;
  const close = () => setSheet(null);
  const reread = () => router.refresh();

  return (
    <section className="stage public">
      <div className="in">
        <article className="pubcard" aria-label={`${initial.name}'s page`}>
          <PageCard
            data={initial}
            actions={hub ? { onTip: () => setSheet("tip"), onPledge: () => setSheet("pledge"), onRefund: () => setSheet("refund") } : {}}
            live
          />
        </article>
        <div className="ctl">
          <a className="btn sm" href={gnoweb} target="_blank" rel="noopener noreferrer"><Icon name="home" /> See it on gno.land ↗</a>
          <Link className="btn b-shu sm" href="/make">Make your own page</Link>
        </div>
        {!hasHome && (
          <p className="hint" style={{ textAlign: "center" }}>This wallet uses the Noren hub but has no home page yet, so gno.land shows only its tips.</p>
        )}
      </div>
      {sheet === "tip" && hub && <TipSheet hub={hub} name={initial.name} wallet={wallet} onClose={close} onPaid={reread} />}
      {sheet === "pledge" && hub?.goal && (
        <PledgeSheet hub={hub} goal={hub.goal} name={initial.name} height={initial.height} blockSeconds={initial.blockSeconds} wallet={wallet} onClose={close} onPaid={reread} />
      )}
      {sheet === "refund" && hub?.goal && <RefundSheet hub={hub} goal={hub.goal} wallet={wallet} onClose={close} onPaid={reread} />}
    </section>
  );
}
