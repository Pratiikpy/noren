"use client";

import Link from "next/link";

import { config } from "@/lib/config";

import { PageCard, type PageCardActions, type PageCardData } from "./PageCard";
import { Icon } from "./Sprite";

/**
 * A page as its visitors use it. The card is read from the chain on the
 * server; fan actions (tips, pledges, wishes, reactions, unlocks) are wired in
 * by the containers that own each flow.
 */
export function LivePage({ initial, hasHome, actions }: { initial: PageCardData; hasHome: boolean; actions?: PageCardActions }) {
  const gnoweb = `${config.gnowebUrl}/u/${initial.handle}`;
  return (
    <section className="stage public">
      <div className="in">
        <article className="pubcard" aria-label={`${initial.name}'s page`}>
          <PageCard data={initial} actions={actions} live />
        </article>
        <div className="ctl">
          <a className="btn sm" href={gnoweb} target="_blank" rel="noopener noreferrer"><Icon name="home" /> See it on gno.land ↗</a>
          <Link className="btn b-shu sm" href="/make">Make your own page</Link>
        </div>
        {!hasHome && (
          <p className="hint" style={{ textAlign: "center" }}>This wallet uses the Noren hub but has no home page yet, so gno.land shows only its tips.</p>
        )}
      </div>
    </section>
  );
}
