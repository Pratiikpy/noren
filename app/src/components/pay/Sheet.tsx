"use client";

// The parts every payment sheet shares: the overlay and dialog, the wallet
// states, the hand-off to Adena, the error and the "seal is waiting" prompt.
// The forms (tip, pledge, refund) only decide what to send.

import Link from "next/link";
import { useRef, useState } from "react";

import { networkName, send, WalletError } from "@/lib/adena";
import { resolvePage } from "@/lib/chain";
import { config, txUrl } from "@/lib/config";
import { gnot } from "@/lib/gno";
import type { AdenaMessage } from "@/lib/tx";
import type { useWallet } from "@/lib/use-wallet";

import type { Face } from "../Koban";
import { Icon } from "../Sprite";
import { toast } from "../Toast";
import { useModal } from "../useModal";

export type Wallet = ReturnType<typeof useWallet>;

export type Phase =
  | { kind: "form" }
  | { kind: "sending" }
  | { kind: "done"; ugnot: number; hash: string; fanHasPage: boolean }
  | { kind: "error"; message: string };

/** Runs one payment: Adena, then whether the payer has a page of their own. */
export function usePayment(wallet: Wallet, onPaid: () => void) {
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [face, setFace] = useState<Face>("normal");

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
    try {
      const stale = opts.precheck ? await opts.precheck().catch(() => null) : null;
      if (stale) {
        setFace("worried");
        setPhase({ kind: "error", message: `${stale} Nothing was sent.` });
        return;
      }
      const hash = await send(messages, opts);
      const own = await resolvePage(payer).catch(() => null);
      setPhase({ kind: "done", ugnot: opts.shownUgnot, hash, fanHasPage: !!own });
      setFace("happy");
      onPaid();
      void wallet.refresh();
    } catch (e) {
      setFace("worried");
      setPhase({ kind: "error", message: e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong." });
    }
  }

  return { phase, face, pay };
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

export function WalletBar({ wallet, what }: { wallet: Wallet; what: string }) {
  const s = wallet.state;
  if (s.status === "checking") return <div className="plain" role="status">Looking for the Adena wallet…</div>;
  if (s.status === "missing") {
    return (
      <div className="plain">
        {what} needs Adena, the gno.land wallet. <a href="https://adena.app" target="_blank" rel="noopener noreferrer">Get Adena (2 minutes) ↗</a>, then come back to this page.
      </div>
    );
  }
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
        <span className="bal">{gnot(s.account.balanceUgnot)} GNOT</span>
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
          <p className="rules" role="status">When Adena says the transaction was submitted, press Close there.</p>
        </>
      ) : (
        <button className="go" type="button" disabled={!ready} onClick={onSend}>{label}</button>
      )}
    </>
  );
}

export function TxLink({ hash }: { hash: string }) {
  return <a href={txUrl(hash)} target="_blank" rel="noopener noreferrer">transaction ↗</a>;
}

/** After a fan pays: their seal shows on their own page, or is waiting for one. */
export function SealPrompt({ fanHasPage }: { fanHasPage: boolean }) {
  if (fanHasPage) return <p className="rules">The seal is on your page now.</p>;
  return (
    <div className="plain" style={{ textAlign: "center" }}>
      <b>Your seal is waiting.</b> Open your own page to show it: your wallet is ready, it takes one signature.
      <Link className="go" href="/make" style={{ display: "block", marginTop: 10, textDecoration: "none" }}>Open my page</Link>
    </div>
  );
}
