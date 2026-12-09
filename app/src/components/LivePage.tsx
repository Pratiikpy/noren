"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { hasUnlocked } from "@/lib/chain";

import { config } from "@/lib/config";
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
export function LivePage({ initial, hasHome }: { initial: PageCardData; hasHome: boolean }) {
  const router = useRouter();
  const wallet = useWallet();
  const [sheet, setSheet] = useState<"tip" | "pledge" | "refund" | null>(null);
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
  const reread = () => {
    router.refresh();
    setRecheck((n) => n + 1);
  };
  // Which paid links the connected wallet has unlocked, read from the hub.
  const [recheck, setRecheck] = useState(0);
  const [unlockedFor, setUnlocked] = useState<{ viewer: string; ids: Set<string> }>({ viewer: "", ids: new Set() });
  const viewer = wallet.state.status === "connected" ? wallet.state.account.address : "";
  const linkIds = (hub?.paidLinks ?? []).map((l) => l.id).join(",");
  useEffect(() => {
    if (!viewer || !hub || !linkIds) return;
    let gone = false;
    const ids = linkIds.split(",");
    Promise.all(ids.map((id) => (viewer === hub.owner ? Promise.resolve(true) : hasUnlocked(hub.owner, id, viewer)))).then(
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

  return (
    <section className="stage public">
      <div className="in">
        <article className="pubcard" aria-label={`${initial.name}'s page`}>
          <PageCard
            data={initial}
            actions={hub ? { onTip: () => setSheet("tip"), onPledge: () => setSheet("pledge"), onRefund: () => setSheet("refund"), onUnlock: (id) => setPaidLink(id), onOpenPaid: (id) => setPaidLink(id), unlocked,
              onReact: community.react, reacted: community.reacted, onHang: community.hang, busy: community.busy,
              ...(community.isOwner ? { onPin: community.pin, onHide: community.hide, onEmaWall: community.setWall } : {}) } : {}}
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
      {paidLink && hub?.paidLinks.some((l) => l.id === paidLink) && (
        <UnlockSheet hub={hub} link={hub.paidLinks.find((l) => l.id === paidLink)!} name={initial.name} wallet={wallet} onClose={close} onPaid={reread} />
      )}
      {sheet === "refund" && hub?.goal && <RefundSheet hub={hub} goal={hub.goal} wallet={wallet} onClose={close} onPaid={reread} />}
    </section>
  );
}
