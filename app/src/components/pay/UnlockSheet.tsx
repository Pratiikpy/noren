"use client";

// A fan pays a paid link's price once (it goes straight to the owner, like a
// tip), then proves their wallet with a signature to receive the link's
// address. A wallet that already paid, or the owner, only signs.

import { linkUnchanged } from "@/lib/prechecks";
import { useEffect, useState } from "react";

import { hasUnlocked, isSupporter } from "@/lib/chain";
import { feeUgnot, storage, worstDepositUgnot } from "@/lib/costs";
import { gnot } from "@/lib/gno";
import { openPaidLink, paidLinkStatus } from "@/lib/paid-links";
import { md } from "@/lib/text";
import { unlock } from "@/lib/tx";
import type { HubPage, PaidLink } from "@/lib/views";

import { Koban } from "../Koban";
import { Icon } from "../Sprite";

import { Problem, SealPrompt, SendButton, SheetShell, TxLink, usePayment, WalletBar, type Wallet } from "./Sheet";
import { firstName } from "./TipSheet";

type Access = "unknown" | "unreadable" | "paid" | "owner" | "none";

export function UnlockSheet({ hub, link, name, wallet, onClose, onPaid }: { hub: HubPage; link: PaidLink; name: string; wallet: Wallet; onClose: () => void; onPaid: () => void }) {
  const first = firstName(name);
  const [fetched, setAccess] = useState<Exclude<Access, "owner">>("unknown");
  const [retry, setRetry] = useState(0);
  const [newSupporter, setNewSupporter] = useState(true);
  const [url, setUrl] = useState("");
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  // Before anyone pays: can the server deliver this link as it is on chain?
  const [deliverable, setDeliverable] = useState<{ ready: boolean; reason?: string } | null>(null);
  useEffect(() => {
    let gone = false;
    paidLinkStatus(hub.owner, link.id).then(
      (s) => !gone && setDeliverable(s),
      (e: unknown) => !gone && setDeliverable({ ready: false, reason: e instanceof Error ? e.message : "The Noren server didn't answer." }),
    );
    return () => {
      gone = true;
    };
  }, [hub.owner, link.id, link.secretHash]);
  const { phase, face, pay } = usePayment(wallet, onPaid);
  const account = wallet.state.status === "connected" ? wallet.state.account : null;
  const isOwner = account?.address === hub.owner;
  const access: Access = isOwner ? "owner" : fetched;
  const paid = access === "paid" || access === "owner" || phase.kind === "done";
  const undeliverable = !!deliverable && !deliverable.ready && !isOwner;

  useEffect(() => {
    if (!account || isOwner) return;
    let gone = false;
    Promise.all([hasUnlocked(hub.owner, link.id, account.address, link.secretHash), isSupporter(hub.owner, account.address)]).then(
      ([yes, supporter]) => {
        if (gone) return;
        setAccess(yes ? "paid" : "none");
        setNewSupporter(!supporter);
      },
      // Never "not unlocked" on a failed read: that would ask a buyer to pay twice.
      () => !gone && setAccess("unreadable"),
    );
    return () => {
      gone = true;
    };
  }, [account, isOwner, hub.owner, link.id, link.secretHash, retry]);

  async function reveal() {
    if (!account) return;
    setOpening(true);
    setOpenError("");
    try {
      setUrl(await openPaidLink(account.address, hub.owner, link.id));
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "Couldn't open the link.");
    } finally {
      setOpening(false);
    }
  }

  // The most it can cost on top of the price, with room for the storage index to grow.
  const cost = feeUgnot([unlock("", "", "", "", 0)]) + worstDepositUgnot(storage.unlock(newSupporter));
  const short = account ? account.balanceUgnot < link.priceUgnot + cost : false;

  return (
    <SheetShell label={`Unlock ${md(link.label)}`} busy={(phase.kind === "sending" && !phase.stuck) || opening} onClose={onClose}>
      <div className="sb">
        <Koban face={paid ? "happy" : face} style={{ width: 80, display: "block", margin: "0 auto -2px" }} />
        <h2 className="st5">{paid ? "Unlocked" : "Unlock"} “{md(link.label)}”</h2>
        <p>{gnot(link.priceUgnot)} GNOT, once · straight to {first}&apos;s wallet</p>
        {/* A link the site cannot deliver says so first, before anyone is asked for a wallet. */}
        {undeliverable ? <Problem reason={deliverable?.reason ?? "This link can't open right now. Don't pay for it now."} /> : <WalletBar wallet={wallet} what="Unlocking a link" />}
        {account && access === "unknown" && <div className="plain" role="status">Checking whether this wallet already unlocked it…</div>}
        {account && access === "unreadable" && (
          <div className="warnbox" role="alert">
            Noren couldn&apos;t check whether this wallet already unlocked it, so it won&apos;t ask you to pay yet.{" "}
            <button type="button" className="linkish" onClick={() => { setAccess("unknown"); setRetry((n) => n + 1); }}>Check again</button>
          </div>
        )}
        {account && access === "none" && phase.kind !== "done" && deliverable === null && <div className="plain" role="status">Checking that this link can open…</div>}
        {account && access === "none" && phase.kind !== "done" && deliverable?.ready && (
          <>
            {short ? (
              <Problem reason={`Not enough GNOT: this needs ${gnot(link.priceUgnot + cost)} GNOT with the network fee, and your wallet holds ${gnot(account.balanceUgnot)} GNOT.`} />
            ) : (
              <div className="plain">You pay <b>{gnot(link.priceUgnot)} GNOT</b> once; the link stays open for this wallet. Network fee and storage ≈ {gnot(cost)} GNOT. Then one signature (no funds) proves it&apos;s you, and the link opens.</div>
            )}
            <SendButton
              phase={phase}
              ready={!short}
              label={`Unlock for ${gnot(link.priceUgnot)} GNOT`}
              onSend={() => void pay([unlock(account.address, hub.owner, link.id, link.secretHash, link.priceUgnot)], { spendUgnot: link.priceUgnot, storageBytes: storage.unlock(newSupporter), memo: "noren unlock", precheck: () => linkUnchanged(hub.owner, link.id, link.secretHash, link.priceUgnot), shownUgnot: link.priceUgnot })}
            />
          </>
        )}
        {account && paid && (
          <>
            {phase.kind === "done" && <p className="rules">{gnot(phase.ugnot)} GNOT sent to {first} · <TxLink hash={phase.hash} /></p>}
            {url ? (
              <div className="plain" style={{ wordBreak: "break-all" }}>
                <a className="go" href={url} target="_blank" rel="noopener noreferrer nofollow" style={{ display: "block", textDecoration: "none", marginBottom: 8 }}>
                  <Icon name="unlock" /> Open the link
                </a>
                {url}
              </div>
            ) : (
              <button className="go" type="button" disabled={opening} onClick={() => void reveal()}>
                {opening ? "Sign in Adena (no funds move)…" : access === "owner" ? "Open my link" : "Show my link"}
              </button>
            )}
            {openError && <div className="warnbox" role="alert">{openError}</div>}
            {phase.kind === "done" && <SealPrompt fanHasPage={phase.fanHasPage} />}
          </>
        )}
      </div>
    </SheetShell>
  );
}
