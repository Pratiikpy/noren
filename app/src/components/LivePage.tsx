"use client";

import { refreshPage } from "@/app/actions";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { getEma, hasUnlocked } from "@/lib/chain";
import type { Ema, Goal, HubPage } from "@/lib/views";

import { config, webPath } from "@/lib/config";
import { md } from "@/lib/text";
import { useWallet } from "@/lib/use-wallet";

import { PageCard, type PageCardData } from "./PageCard";
import { Icon } from "./Sprite";
import { PledgeSheet } from "./pay/PledgeSheet";
import { RefundSheet } from "./pay/RefundSheet";
import { TipSheet } from "./pay/TipSheet";
import { UnlockSheet } from "./pay/UnlockSheet";
import { useCommunity } from "./useCommunity";

/**
 * A page as its visitors use it. The card is read from the chain on the
 * server; after a fan acts, the page is read again so the new supporter,
 * seal and totals come from the chain, not from a local guess.
 */
/** The page on an earlier hub version (ADR-28): not moved yet, or a goal settling there. */
export type EarlierHub = { hubPath: string; moved: boolean; goalTitle: string };

export function LivePage({ initial, hasHome, reviewPath = null, earlier = null, unread = [], unavailable = [] }: { initial: PageCardData; hasHome: boolean; /** The page realm's path while gno.land's approver reviews it (mainnet). */ reviewPath?: string | null; earlier?: EarlierHub | null; unread?: string[]; unavailable?: string[] }) {
  const router = useRouter();
  const wallet = useWallet();
  const [sheet, setSheet] = useState<"tip" | "pledge" | "refund" | null>(null);
  /** The goal a refund sheet is for: the current goal or an earlier one still holding pledges. */
  const [refundGoal, setRefundGoal] = useState<number | null>(null);
  const [chosenLink, setPaidLink] = useState<string | null>(null);
  // A visit from gnoweb's "Unlock on Noren" button carries ?unlock=<id> and
  // opens that link's sheet, where the site checks it before the buyer pays.
  const fromUrl = useSearchParams().get("unlock");
  const [urlDismissed, setUrlDismissed] = useState(false);
  const gnoweb = `${config.gnowebUrl}/u/${initial.handle}`;
  const hub = initial.hub;
  const close = () => {
    setSheet(null);
    setPaidLink(null);
    setUrlDismissed(true);
    // Drop ?unlock= once the sheet closes so a reload does not reopen it.
    const url = new URL(window.location.href);
    if (url.searchParams.has("unlock")) {
      url.searchParams.delete("unlock");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
  };
  const paidLink = chosenLink ?? (!urlDismissed && fromUrl && hub?.paidLinks.some((l) => l.id === fromUrl) ? fromUrl : null);
  // A node can answer a block behind right after a transaction, so the page is
  // read again at once and once more after the next block.
  const reread = () => {
    // The server keeps a page's reads for a few seconds: expire them first so the
    // re-render shows this transaction (read-your-own-writes), then once more a
    // block later, when every node has it.
    const again = () => refreshPage(initial.handle, initial.address).catch(() => undefined).finally(() => router.refresh());
    void again();
    setRecheck((n) => n + 1);
    window.setTimeout(() => {
      void again();
      setRecheck((n) => n + 1);
    }, Math.round(initial.blockSeconds * 1000) + 1_500);
  };
  // Which paid links the connected wallet has unlocked, read from the hub.
  const [recheck, setRecheck] = useState(0);
  const [unlockedFor, setUnlocked] = useState<{ viewer: string; ids: Set<string> }>({ viewer: "", ids: new Set() });
  const viewer = wallet.state.status === "connected" ? wallet.state.account.address : "";
  // id:hash pairs, so an unlock carried from an earlier hub is recognised (hasUnlocked).
  const linkIds = (hub?.paidLinks ?? []).map((l) => `${l.id}:${l.secretHash}`).join(",");
  useEffect(() => {
    if (!viewer || !hub || !linkIds) return;
    let gone = false;
    const pairs = linkIds.split(",").map((p) => p.split(":"));
    const ids = pairs.map(([id]) => id);
    Promise.all(pairs.map(([id, hash]) => (viewer === hub.owner ? Promise.resolve(true) : hasUnlocked(hub.owner, id, viewer, hash)))).then(
      (yes) => !gone && setUnlocked({ viewer, ids: new Set(ids.filter((_, i) => yes[i])) }),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [viewer, hub, linkIds, recheck]);
  // Only ever show the unlocks of the wallet that is connected now.
  const unlocked = viewer && unlockedFor.viewer === viewer ? unlockedFor.ids : new Set<string>();
  const community = useCommunity(hub, wallet, reread);
  // Hidden wishes are not sent to visitors; the owner reads the full wall here to moderate it.
  const [ownerWall, setOwnerWall] = useState<Ema[] | null>(null);
  useEffect(() => {
    if (!community.isOwner || !hub) return;
    let gone = false;
    getEma(hub.owner, 30).then((list) => !gone && setOwnerWall(list), () => undefined);
    return () => {
      gone = true;
    };
  }, [community.isOwner, hub, recheck]);
  const data = community.isOwner && ownerWall ? { ...initial, ema: ownerWall } : initial;

  return (
    <section className="stage public">
      <div className="in">
        <article className="pubcard" aria-label={`${initial.name}'s page`}>
          <PageCard
            data={data}
            actions={hub ? { onTip: () => setSheet("tip"), onPledge: () => setSheet("pledge"), onRefund: (id) => { setRefundGoal(id); setSheet("refund"); }, onUnlock: (id) => setPaidLink(id), onOpenPaid: (id) => setPaidLink(id), unlocked, unavailable: new Set(unavailable),
              onReact: community.react, reacted: community.reacted, onHang: community.hang, busy: community.busy,
              ...(community.isOwner ? { onPin: community.pin, onHide: community.hide, onEmaWall: community.setWall } : {}) } : {}}
            live
          />
        </article>
        <div className="ctl">
          <a className="btn sm" href={gnoweb} target="_blank" rel="noopener noreferrer"><Icon name="home" /> See it on gno.land ↗</a>
          <Link className="btn sm" href="/make">Make your own page</Link>
        </div>
        <p className="hint" style={{ textAlign: "center", marginTop: 6 }}>gno.land shows the same page straight from the chain, with no Noren server in between.</p>
        {earlier && <EarlierNote earlier={earlier} owner={initial.address} />}
        {unread.length > 0 && (
          <p className="hint" role="status" style={{ textAlign: "center" }}>
            gno.land didn&apos;t answer for {unread.join(" and ")} just now, so they aren&apos;t shown. <button type="button" className="linkish" onClick={() => router.refresh()}>Try again</button>
          </p>
        )}
        {!hasHome && reviewPath && (
          <p className="carry" role="status" style={{ maxWidth: 520, margin: "14px auto 0" }}>
            This page is opening. gno.land reviews every new page before it goes live, which usually takes about an hour, and it appears here
            on its own: there is nothing to do or pay again. Tips already work.{" "}
            <a href={`https://gpas.gno.land/?path=${encodeURIComponent(reviewPath)}`} target="_blank" rel="noopener noreferrer">See the review ↗</a>
          </p>
        )}
        {!hasHome && !reviewPath && (
          <p className="hint" style={{ textAlign: "center" }}>This wallet uses the Noren hub but has no home page yet, so gno.land shows only its tips.</p>
        )}
      </div>
      {sheet === "tip" && hub && <TipSheet hub={hub} name={initial.name} wallet={wallet} onClose={close} onPaid={reread} />}
      {sheet === "pledge" && hub?.goal && (
        <PledgeSheet hub={hub} goal={hub.goal} name={initial.name} height={initial.height} blockSeconds={initial.blockSeconds} wallet={wallet} onClose={close} onPaid={reread} />
      )}
      {paidLink && hub?.paidLinks.some((l) => l.id === paidLink) && (
        <UnlockSheet hub={hub} link={hub.paidLinks.find((l) => l.id === paidLink)!} name={initial.name} wallet={wallet} onClose={close} onPaid={reread} />
      )}
      {sheet === "refund" && hub && refundTarget(hub, refundGoal) && <RefundSheet hub={hub} goal={refundTarget(hub, refundGoal)!} wallet={wallet} onClose={close} onPaid={reread} />}
    </section>
  );
}

/** The goal a refund is for: the current goal, or an earlier one the hub still lists. */
function refundTarget(hub: HubPage, id: number | null): Goal | null {
  if (hub.goal && (id === null || hub.goal.id === id)) return hub.goal;
  return hub.settling.find((g) => g.id === id) ?? null;
}

function EarlierNote({ earlier, owner }: { earlier: EarlierHub; owner: string }) {
  const href = `${config.gnowebUrl}${webPath(earlier.hubPath)}:page/${owner}`;
  return (
    <p className="carry" role="note" style={{ maxWidth: 520, margin: "14px auto 0" }}>
      {earlier.moved ? (
        <>An earlier goal, &ldquo;{md(earlier.goalTitle)}&rdquo;, settles on the earlier Noren hub: the owner withdraws and backers take their pledges back there.{" "}</>
      ) : (
        <>This page has not moved to the new Noren hub yet. Until its owner publishes again, it takes tips on the earlier hub.{" "}</>
      )}
      <a href={href} target="_blank" rel="noopener noreferrer">Open the earlier hub ↗</a>
    </p>
  );
}
