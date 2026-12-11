"use client";

// A fan picks how many of the page's unit to buy (or any amount), adds an
// optional public message and approves once in Adena. The GNOT goes through
// the hub straight to the owner; the fan becomes a supporter and wears the
// page's 応援 seal.

import { pageTakesTips } from "@/lib/prechecks";
import { useEffect, useRef, useState } from "react";

import { isSupporter } from "@/lib/chain";
import { storage } from "@/lib/costs";
import { gnot, LIMITS, unit as unitOf, decimalInput } from "@/lib/gno";
import { callName, md } from "@/lib/text";
import { checkTip, QUANTITIES, tipCostUgnot, tipFeeUgnot, tipUsualUgnot, type TipChoice } from "@/lib/tips";
import { tip } from "@/lib/tx";
import type { HubPage } from "@/lib/views";

import { Koban } from "../Koban";
import { Icon } from "../Sprite";
import { burstFrom, toast } from "../Toast";

import { Problem, SealPrompt, SendButton, SheetShell, TxLink, usePayment, WalletBar, type Wallet } from "./Sheet";
import { isTestnet } from "@/lib/config";

/** The page's name as used in a sentence (kept under this name for the other sheets). */
export function firstName(name: string): string {
  return callName(name);
}

export function TipSheet({ hub, name, wallet, onClose, onPaid }: { hub: HubPage; name: string; wallet: Wallet; onClose: () => void; onPaid: () => void }) {
  const u = unitOf(hub.unit);
  const first = firstName(name);
  const [choice, setChoice] = useState<TipChoice>({ quantity: 1, custom: "" });
  const [message, setMessage] = useState("");
  const [firstTime, setFirstTime] = useState(true);
  const stamp = useRef<HTMLDivElement>(null);
  const { phase, face, pay } = usePayment(wallet, onPaid);
  const account = wallet.state.status === "connected" ? wallet.state.account : null;
  const msg = message.trim();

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
    if (phase.kind === "done") burstFrom(stamp.current, 18);
  }, [phase.kind]);

  const check = account
    ? checkTip({ choice, priceUgnot: hub.priceUgnot, message: msg, fan: account.address, owner: hub.owner, balanceUgnot: account.balanceUgnot, firstTime })
    : null;

  return (
    <SheetShell label={`Buy ${first} a ${u.name}`} busy={(phase.kind === "sending" && !phase.stuck)} onClose={onClose}>
      {phase.kind === "done" ? (
        <div className="done">
          <Koban face="happy" style={{ width: 110, display: "block", margin: "0 auto" }} />
          <div className="bigstamp" ref={stamp}><div><b>応援</b>SUPPORTER</div></div>
          <h2 className="st5">You support {first}!</h2>
          <p>{gnot(phase.ugnot)} GNOT sent straight to their wallet · <TxLink hash={phase.hash} /></p>
          {hub.thanks && <blockquote className="thx">{md(hub.thanks)}<cite>{name}</cite></blockquote>}
          <SealPrompt fanHasPage={phase.fanHasPage} />
          <ShareSupport first={first} />
          <div className="rules"><button type="button" className="ghost" onClick={onClose}>Back to the page</button></div>
        </div>
      ) : (
        <div className="sb">
          <Koban face={face} style={{ width: 80, display: "block", margin: "0 auto -2px" }} />
          <h2 className="st5">Buy {first} a {u.name}</h2>
          <p>Straight to their wallet · 0% Noren fee</p>
          <p className="rules" style={{ marginTop: 6 }}>
            1 {u.name} = {gnot(hub.priceUgnot)} GNOT, sent to {name} (<code className="mono">{hub.owner.slice(0, 8)}…{hub.owner.slice(-4)}</code>) the moment you approve. Nothing recurring. gno.land adds a network fee of up to {gnot(tipFeeUgnot())} GNOT.
            {isTestnet() && " This is the gno.land testnet: GNOT here is test money."}
          </p>
          <WalletBar wallet={wallet} what="Tipping" />
          {account && (
            <>
              <div className="amts" role="group" aria-label="How many">
                {QUANTITIES.map((q) => (
                  <button key={q} type="button" aria-pressed={choice.custom === "" && choice.quantity === q} onClick={() => setChoice({ quantity: q, custom: "" })}>
                    <Icon name={u.key} className="ib" />×{q}<span className="vh"> {u.name}, </span>
                    <small>{gnot(q * hub.priceUgnot)} GNOT</small>
                  </button>
                ))}
              </div>
              <label className="pwyw">
                or any amount
                <input type="text" inputMode="decimal" value={choice.custom} placeholder={gnot(choice.quantity * hub.priceUgnot)} aria-label="Any amount in GNOT" onChange={(e) => setChoice({ ...choice, custom: decimalInput(e.target.value) })} />
                GNOT
              </label>
              <input type="text" value={message} maxLength={LIMITS.message} placeholder="Add a public message (optional)" aria-label="Public message" onChange={(e) => setMessage(e.target.value)} />
              {check && !check.ok && <Problem reason={check.reason} />}
              {check?.ok && (
                <div className="plain">
                  You send <b>{gnot(check.ugnot)} GNOT</b> to {name} now. Nothing recurring. gno.land usually takes about {gnot(tipUsualUgnot(firstTime, msg))} GNOT on top: the network fee{firstTime ? " and a one-time deposit for your supporter record on this page" : ""}, a little more if its storage index has to grow just then. <b>At most {gnot(check.ugnot + tipCostUgnot(firstTime, msg))} GNOT leaves your wallet.</b>
                </div>
              )}
              <SendButton
                phase={phase}
                ready={!!check?.ok}
                label={check?.ok ? `Send ${gnot(check.ugnot)} GNOT` : "Send"}
                onSend={() => check?.ok && account && void pay([tip(account.address, hub.owner, check.ugnot, msg)], { spendUgnot: check.ugnot, storageBytes: storage.tip(firstTime, msg), memo: "noren tip", precheck: () => pageTakesTips(hub.owner), shownUgnot: check.ugnot })}
              />
              <div className="rules">You become a supporter and wear {first}&apos;s <span lang="ja">応援</span> (ōen, &ldquo;cheering you on&rdquo;) seal on your own Noren page. Messages are public.</div>
            </>
          )}
        </div>
      )}
    </SheetShell>
  );
}

/** Shares the page just supported: the system share sheet where there is one, else the link is copied. */
function ShareSupport({ first }: { first: string }) {
  async function share() {
    const url = `${window.location.origin}${window.location.pathname}`;
    const text = `I support ${first} on Noren.`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: first, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      toast("Link copied: paste it anywhere.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      toast("This browser wouldn't share or copy. Copy the address bar instead.", "worried");
    }
  }
  return (
    <div className="rules" style={{ marginTop: 10 }}>
      <button type="button" className="go alt" onClick={() => void share()}>Share that you support {first}</button>
    </div>
  );
}
