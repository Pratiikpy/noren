"use client";

// The parts every payment sheet shares: the overlay and dialog, the wallet
// states, the hand-off to Adena, the error and the "seal is waiting" prompt.
// The forms (tip, pledge, refund) only decide what to send.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { networkName, send, WalletError } from "@/lib/adena";
import { balanceUgnot, resolvePage } from "@/lib/chain";
import { config, isTestnet, txUrl } from "@/lib/config";
import { onMobile } from "@/lib/device";
import { gnot } from "@/lib/gno";
import type { AdenaMessage } from "@/lib/tx";
import type { useWallet } from "@/lib/use-wallet";

import { Ext } from "../Ext";
import type { Face } from "../Koban";
import { SendToComputer } from "../SendToComputer";
import { Icon } from "../Sprite";
import { toast } from "../Toast";
import { useModal } from "../useModal";

export type Wallet = ReturnType<typeof useWallet>;

export type Phase =
  | { kind: "form" }
  /** stuck: Adena has not answered for a while; the sheet can be closed again. */
  | { kind: "sending"; stuck?: boolean }
  /** hash is "" when the chain shows the payment but Adena reported an error. */
  | { kind: "done"; ugnot: number; hash: string; fanHasPage: FanPage }
  | { kind: "error"; message: string };

/** One clear instruction for the Adena window, the same in every sheet. */
export const ADENA_STEP = "Approve in the Adena window. When Adena confirms the transaction was sent, close that window; this page carries on by itself.";

/** After this long without an answer from Adena the sheet can be closed again. */
const STUCK_MS = 20_000;

/** Runs one payment: Adena, then whether the payer has a page of their own. */
export function usePayment(wallet: Wallet, onPaid: () => void) {
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [face, setFace] = useState<Face>("normal");
  const sending = phase.kind === "sending" && !phase.stuck;
  useEffect(() => {
    if (!sending) return;
    const t = setTimeout(() => setPhase((p) => (p.kind === "sending" ? { kind: "sending", stuck: true } : p)), STUCK_MS);
    return () => clearTimeout(t);
  }, [sending]);

  /**
   * precheck re-reads, just before Adena opens, what the transaction depends
   * on (a goal still open, a link unchanged); a reason it returns is shown
   * and nothing is sent. Adena 1.23.1 shows only "Insufficient Fees" when the
   * chain would refuse a transaction, so the common races are caught here.
   */
  async function pay(
    messages: AdenaMessage[],
    opts: { spendUgnot: number; storageBytes: number; memo: string; shownUgnot: number; precheck?: () => Promise<string | null> },
  ) {
    if (wallet.state.status !== "connected") return;
    const payer = wallet.state.account.address;
    setPhase({ kind: "sending" });
    let before: number | null = null;
    try {
      // A check that could not run is not a pass: the payment waits for a clear answer.
      let stale: string | null;
      try {
        stale = opts.precheck ? await opts.precheck() : null;
      } catch {
        stale = "Noren couldn't confirm this is still open on gno.land just now. Try again in a moment.";
      }
      if (stale) {
        setFace("worried");
        setPhase({ kind: "error", message: `${stale} Nothing was sent.` });
        return;
      }
      before = opts.spendUgnot > 0 ? await balanceUgnot(payer).catch(() => null) : null;
      const hash = await send(messages, opts);
      paid(hash);
    } catch (e) {
      // Adena can report a failure for a transaction the chain accepted (a
      // dropped connection). Before offering Send again, look at the wallet.
      if (e instanceof WalletError && e.kind === "failed" && before !== null && (await wentThrough(payer, before, opts.spendUgnot))) {
        paid("");
        return;
      }
      setFace("worried");
      const unsure = e instanceof WalletError && e.kind === "failed" && before === null && opts.spendUgnot > 0;
      const message = e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong on our side. Nothing was sent.";
      setPhase({ kind: "error", message: unsure ? `${message} Check your wallet's activity in Adena before sending again.` : message });
    }

    function paid(hash: string) {
      // The receipt shows at once; whether the payer has a page fills in after,
      // and nothing is said about their page until it is known.
      setPhase({ kind: "done", ugnot: opts.shownUgnot, hash, fanHasPage: "checking" });
      setFace("happy");
      onPaid();
      void wallet.refresh();
      resolvePage(payer).then(
        (own) => setPhase((p) => (p.kind === "done" ? { ...p, fanHasPage: own ? "yes" : "no" } : p)),
        () => setPhase((p) => (p.kind === "done" ? { ...p, fanHasPage: "unknown" } : p)),
      );
    }
  }

  return { phase, face, pay };
}

/** Whether the payer's balance fell by at least the amount sent, within a couple of blocks. */
async function wentThrough(payer: string, before: number, spent: number): Promise<boolean> {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, Math.round(config.blockSeconds * 1000)));
    const after = await balanceUgnot(payer).catch(() => null);
    if (after !== null && before - after >= spent) return true;
  }
  return false;
}

export function SheetShell({ label, busy, onClose, children }: { label: string; busy: boolean; onClose: () => void; children: React.ReactNode }) {
  const sheet = useRef<HTMLDivElement>(null);
  useModal(sheet, { onClose, canClose: !busy });
  return (
    <div className="tipm" role="presentation" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sheet on" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={sheet}>
        <div className="grab" />
        {children}
      </div>
    </div>
  );
}

/**
 * What someone without the wallet does next: install it, get test GNOT, come
 * back. On a phone, where the extension cannot be installed, send the page to
 * a computer instead (audit UXC-8); link builds what is sent, this page by default.
 */
export function GetReady({ what, link }: { what: string; link?: () => string }) {
  if (onMobile()) {
    return (
      <div className="plain getready">
        <b>{what} needs the Adena wallet, which runs as a browser extension on a computer.</b>
        <p>Send this page to your computer and open it there.</p>
        <SendToComputer title="A Noren page" link={link ?? (() => window.location.href)} />
      </div>
    );
  }
  return (
    <div className="plain getready">
      <b>{what} needs the Adena wallet.</b>
      <ol>
        <li><Ext href="https://adena.app">Install Adena</Ext>, the gno.land wallet: a browser extension, about 2 minutes.</li>
        {isTestnet() && <li><Ext href={config.faucetUrl}>Get free test GNOT</Ext> from the faucet for your new address.</li>}
        <li>Come back to this page and open this again.</li>
      </ol>
    </div>
  );
}

export function WalletBar({ wallet, what }: { wallet: Wallet; what: string }) {
  const s = wallet.state;
  if (s.status === "checking") return <div className="plain" role="status">Looking for the Adena wallet…</div>;
  if (s.status === "missing") return <GetReady what={what} />;
  if (s.status === "disconnected") {
    return (
      <button className="go" type="button" onClick={() => wallet.connect().catch((e: unknown) => toast(e instanceof Error ? e.message : "Adena didn't connect.", "worried"))}>
        <Icon name="wallet" /> Connect Adena
      </button>
    );
  }
  return (
    <>
      <div className="wallet">
        <Icon name="wallet" /><span><b>Adena</b> · {s.account.address.slice(0, 8)}…{s.account.address.slice(-4)}</span>
        <span className="bal">{s.account.balanceKnown ? `${gnot(s.account.balanceUgnot)} GNOT` : "balance unavailable"}</span>
      </div>
      {!s.rightNetwork && (
        <p className="pnote" role="status">Adena is set to another network. When you send, Noren will ask it to switch to {networkName()}.</p>
      )}
    </>
  );
}

/** A check result as the sheet shows it, with a faucet link when GNOT is short. */
export function Problem({ reason }: { reason: string }) {
  return (
    <div className="warnbox" role="alert">
      {reason}
      {/needs/.test(reason) && <> <a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Get test GNOT ↗</a></>}
    </div>
  );
}

export function SendButton({ phase, ready, label, onSend }: { phase: Phase; ready: boolean; label: string; onSend: () => void }) {
  return (
    <>
      {phase.kind === "error" && <div className="warnbox" role="alert">{phase.message}</div>}
      {phase.kind === "sending" ? (
        <>
          <button className="go" type="button" disabled>Confirm in Adena…</button>
          <p className="rules" role="status">
            {phase.stuck
              ? "Adena hasn't answered yet. If you closed its window, you can close this sheet. Check your wallet's activity before sending again."
              : ADENA_STEP}
          </p>
        </>
      ) : (
        <button className="go" type="button" disabled={!ready} onClick={onSend}>{label}</button>
      )}
    </>
  );
}

export function TxLink({ hash }: { hash: string }) {
  // Without a hash (Adena reported an error but the chain shows the payment), say what was checked.
  if (!hash) return <span>confirmed from your wallet balance</span>;
  return <a href={txUrl(hash)} target="_blank" rel="noopener noreferrer">transaction<span aria-hidden="true"> ↗</span><span className="vh"> (opens in a new tab)</span></a>;
}

/** Whether the payer has a Noren page, once the chain has said. */
export type FanPage = "checking" | "yes" | "no" | "unknown";

/** After a fan pays: their seal shows on their own page, or is waiting for one. */
export function SealPrompt({ fanHasPage }: { fanHasPage: FanPage }) {
  // Reserve the line while checking, so the sheet does not jump when it fills in.
  if (fanHasPage === "checking") return <p className="rules" aria-hidden="true">&nbsp;</p>;
  if (fanHasPage === "yes") return <p className="rules" role="status">The seal is on your page now.</p>;
  if (fanHasPage === "unknown") {
    return <p className="rules" role="status">Your seal shows on your own Noren page. <Link href="/make">Open or edit yours</Link></p>;
  }
  return (
    <div className="plain" role="status" style={{ textAlign: "center" }}>
      <b>Your seal is waiting.</b> Open your own page to show it: one signature, about 1.3 to 1.6 GNOT for gno.land&apos;s network fee and storage deposit.
      <Link className="go" href="/make" style={{ display: "block", marginTop: 10, textDecoration: "none" }}>Open my page</Link>
    </div>
  );
}
