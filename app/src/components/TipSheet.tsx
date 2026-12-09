"use client";

// The tip sheet: a fan picks how many of the page's unit to buy (or any
// amount), adds an optional public message and approves once in Adena. The
// GNOT goes from the fan's wallet through the hub straight to the owner; the
// fan becomes a supporter and wears the page's 応援 seal.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { isSupporter, resolvePage } from "@/lib/chain";
import { config } from "@/lib/config";
import { gnot, LIMITS, unit as unitOf } from "@/lib/gno";
import { md } from "@/lib/text";
import { checkTip, QUANTITIES, tipCostUgnot, tipDepositUgnot, type TipChoice } from "@/lib/tips";
import { tip } from "@/lib/tx";
import type { useWallet } from "@/lib/use-wallet";
import type { HubPage } from "@/lib/views";

import { Koban, type Face } from "./Koban";
import { Icon } from "./Sprite";
import { burstFrom, toast } from "./Toast";

type Wallet = ReturnType<typeof useWallet>;

type Phase =
  | { kind: "form" }
  | { kind: "sending" }
  | { kind: "done"; ugnot: number; hash: string; fanHasPage: boolean }
  | { kind: "error"; message: string };

export function TipSheet({
  hub,
  name,
  wallet,
  onClose,
  onTipped,
}: {
  hub: HubPage;
  name: string;
  wallet: Wallet;
  onClose: () => void;
  onTipped: () => void;
}) {
  const u = unitOf(hub.unit);
  const first = name.split(" ")[0].length > 16 ? "them" : name.split(" ")[0] || name;
  const [choice, setChoice] = useState<TipChoice>({ quantity: 1, custom: "" });
  const [message, setMessage] = useState("");
  const [phase, setPhase] = useState<Phase>({ kind: "form" });
  const [firstTime, setFirstTime] = useState(true);
  const [face, setFace] = useState<Face>("normal");
  const sheet = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLDivElement>(null);
  const account = wallet.state.status === "connected" ? wallet.state.account : null;

  // Whether this wallet has supported the page before decides the deposit.
  useEffect(() => {
    if (!account) return;
    let gone = false;
    isSupporter(hub.owner, account.address).then((yes) => !gone && setFirstTime(!yes), () => undefined);
    return () => {
      gone = true;
    };
  }, [account, hub.owner]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && phase.kind !== "sending" && onClose();
    document.addEventListener("keydown", onKey);
    sheet.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [phase.kind, onClose]);

  const check = account
    ? checkTip({ choice, priceUgnot: hub.priceUgnot, message: message.trim(), fan: account.address, owner: hub.owner, balanceUgnot: account.balanceUgnot, firstTime })
    : null;

  async function sendTip() {
    if (!account || !check?.ok) return;
    setPhase({ kind: "sending" });
    try {
      const hash = await send([tip(account.address, hub.owner, check.ugnot, message.trim())], {
        spendUgnot: check.ugnot,
        depositUgnot: tipDepositUgnot(firstTime, message.trim()),
        memo: "noren tip",
      });
      const own = await resolvePage(account.address).catch(() => null);
      setPhase({ kind: "done", ugnot: check.ugnot, hash, fanHasPage: !!own });
      setFace("happy");
      setTimeout(() => burstFrom(stamp.current, 18), 250);
      onTipped();
      void wallet.refresh();
    } catch (e) {
      setFace("worried");
      setPhase({ kind: "error", message: e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong." });
    }
  }

  return (
    <div className="tipm" role="presentation" onClick={(e) => e.target === e.currentTarget && phase.kind !== "sending" && onClose()}>
      <div className="sheet on" role="dialog" aria-modal="true" aria-label={`Buy ${first} a ${u.name}`} tabIndex={-1} ref={sheet}>
        <div className="grab" />
        {phase.kind === "done" ? (
          <div className="done">
            <Koban face="happy" style={{ width: 110, display: "block", margin: "0 auto" }} />
            <div className="bigstamp" ref={stamp}><div><b>応援</b>SUPPORTER</div></div>
            <h5>You support {first}!</h5>
            <p>{gnot(phase.ugnot)} GNOT sent straight to their wallet · <a href={`https://gnoscan.io/transactions/${phase.hash}?chainId=${config.chainId === "onyx-1" ? "onyx" : config.chainId}`} target="_blank" rel="noopener noreferrer">transaction ↗</a></p>
            {hub.thanks && <blockquote className="thx">{md(hub.thanks)}<cite>{name}</cite></blockquote>}
            {phase.fanHasPage ? (
              <p className="rules">The seal is on your page now.</p>
            ) : (
              <div className="plain" style={{ textAlign: "center" }}>
                <b>Your seal is waiting.</b> Open your own page to show it: your wallet is ready, it takes one signature.
                <Link className="go" href="/make" style={{ display: "block", marginTop: 10, textDecoration: "none" }}>Open my page</Link>
              </div>
            )}
            <div className="rules"><button type="button" className="ghost" onClick={onClose}>Back to the page</button></div>
          </div>
        ) : (
          <div className="sb">
            <Koban face={face} style={{ width: 80, display: "block", margin: "0 auto -2px" }} />
            <h5>Buy {first} a {u.name}</h5>
            <p>Straight to their wallet · 0% Noren fee</p>
            <WalletBar wallet={wallet} />
            {account && (
              <>
                <div className="amts" role="group" aria-label="How many">
                  {QUANTITIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      aria-pressed={choice.custom === "" && choice.quantity === q}
                      onClick={() => setChoice({ quantity: q, custom: "" })}
                    >
                      <Icon name={u.key} className="ib" />×{q}
                      <small>{gnot(q * hub.priceUgnot)} GNOT</small>
                    </button>
                  ))}
                </div>
                <label className="pwyw">
                  or any amount
                  <input type="text" inputMode="decimal" value={choice.custom} placeholder={gnot(choice.quantity * hub.priceUgnot)} aria-label="Any amount in GNOT" onChange={(e) => setChoice({ ...choice, custom: e.target.value.replace(/[^\d.]/g, "") })} />
                  GNOT
                </label>
                <input type="text" value={message} maxLength={LIMITS.message} placeholder="Add a public message (optional)" aria-label="Public message" onChange={(e) => setMessage(e.target.value)} />
                {check && !check.ok && <div className="warnbox" role="alert">{check.reason}{/needs/.test(check.reason) && <> <a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Get test GNOT ↗</a></>}</div>}
                {check?.ok && (
                  <div className="plain">
                    You send <b>{gnot(check.ugnot)} GNOT</b> to {name} now. Nothing recurring. Network fee and storage ≈ {gnot(tipCostUgnot(firstTime, message.trim()))} GNOT{firstTime ? " (a first tip here stores your supporter record)" : ""}.
                  </div>
                )}
                {phase.kind === "error" && <div className="warnbox" role="alert">{phase.message}</div>}
                {phase.kind === "sending" ? (
                  <>
                    <button className="go" type="button" disabled>Confirm in Adena…</button>
                    <p className="rules" role="status">When Adena says the transaction was submitted, press Close there.</p>
                  </>
                ) : (
                  <button className="go" type="button" disabled={!check?.ok} onClick={() => void sendTip()}>
                    {check?.ok ? `Send ${gnot(check.ugnot)} GNOT` : "Send"}
                  </button>
                )}
                <div className="rules">You become a supporter and wear {first}&apos;s 応援 seal on your own page. Messages are public.</div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function WalletBar({ wallet }: { wallet: Wallet }) {
  const s = wallet.state;
  if (s.status === "checking") return <div className="plain" role="status">Looking for the Adena wallet…</div>;
  if (s.status === "missing") {
    return (
      <div className="plain">
        Tipping needs Adena, the gno.land wallet. <a href="https://adena.app" target="_blank" rel="noopener noreferrer">Get Adena (2 minutes) ↗</a>, then come back to this page.
      </div>
    );
  }
  if (s.status === "disconnected") {
    return (
      <button
        className="go"
        type="button"
        onClick={() => wallet.connect().catch((e: unknown) => toast(e instanceof Error ? e.message : "Adena didn't connect.", "worried"))}
      >
        <Icon name="wallet" /> Connect Adena
      </button>
    );
  }
  return (
    <div className="wallet">
      <Icon name="wallet" /><span><b>Adena</b> · {s.account.address.slice(0, 8)}…{s.account.address.slice(-4)}</span>
      <span className="bal">{gnot(s.account.balanceUgnot)} GNOT</span>
    </div>
  );
}
