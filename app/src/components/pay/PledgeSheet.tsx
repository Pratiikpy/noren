"use client";

// A fan backs a page's all-or-nothing goal. The pledge is held by the hub,
// not sent to the owner: if the goal reaches its target the owner withdraws
// it; if it misses or is cancelled, the fan takes it back.

import { goalTakesPledges } from "@/lib/prechecks";
import { useEffect, useRef, useState } from "react";

import { isSupporter, pledgeOf } from "@/lib/chain";
import { storage } from "@/lib/costs";
import { gnot, LIMITS, decimalInput } from "@/lib/gno";
import { checkPledge, pledgeCostUgnot, pledgeUsualUgnot } from "@/lib/goals";
import { md } from "@/lib/text";
import { pledge } from "@/lib/tx";
import type { Goal, HubPage } from "@/lib/views";

import { Koban } from "../Koban";
import { burstFrom } from "../Toast";

import { Problem, SealPrompt, SendButton, SheetShell, TxLink, usePayment, WalletBar, type Wallet } from "./Sheet";
import { isTestnet } from "@/lib/config";
import { firstName } from "./TipSheet";

const PICKS = [1, 5, 10] as const;

/**
 * A goal's deadline as a day. The deadline is a block height; block times vary,
 * so the day is an estimate and is always worded as "about".
 */
export function deadlineDate(deadline: number, height: number, blockSeconds: number): string {
  return new Date(Date.now() + Math.max(0, deadline - height) * blockSeconds * 1000).toLocaleDateString("en", { month: "short", day: "numeric" });
}

export function PledgeSheet({
  hub, goal, name, height, blockSeconds, wallet, onClose, onPaid,
}: { hub: HubPage; goal: Goal; name: string; height: number; blockSeconds: number; wallet: Wallet; onClose: () => void; onPaid: () => void }) {
  const first = firstName(name);
  const [amount, setAmount] = useState("1");
  const [message, setMessage] = useState("");
  const [known, setKnown] = useState({ newSupporter: true, firstPledge: true });
  const stamp = useRef<HTMLDivElement>(null);
  const { phase, face, pay } = usePayment(wallet, onPaid);
  const account = wallet.state.status === "connected" ? wallet.state.account : null;
  const msg = message.trim();
  const until = deadlineDate(goal.deadline, height, blockSeconds);
  const left = Math.max(0, goal.targetUgnot - goal.raisedUgnot);

  useEffect(() => {
    if (!account) return;
    let gone = false;
    Promise.all([isSupporter(hub.owner, account.address), pledgeOf(hub.owner, goal.id, account.address)]).then(
      ([supporter, held]) => !gone && setKnown({ newSupporter: !supporter, firstPledge: held === 0 }),
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [account, hub.owner, goal.id]);

  useEffect(() => {
    if (phase.kind === "done") burstFrom(stamp.current, 18);
  }, [phase.kind]);

  const check = account
    ? checkPledge({ amount, message: msg, goal, height, fan: account.address, owner: hub.owner, balanceUgnot: account.balanceUgnot, ...known })
    : null;

  return (
    <SheetShell label={`Back ${md(goal.title)}`} busy={(phase.kind === "sending" && !phase.stuck)} onClose={onClose}>
      {phase.kind === "done" ? (
        <div className="done">
          <Koban face="happy" style={{ width: 110, display: "block", margin: "0 auto" }} />
          <div className="bigstamp" ref={stamp}><div><b>応援</b>BACKER</div></div>
          <h2 className="st5">You back “{md(goal.title)}”!</h2>
          <p>{gnot(phase.ugnot)} GNOT held by the hub until about {until} · <TxLink hash={phase.hash} /></p>
          <div className="plain">If the goal reaches {gnot(goal.targetUgnot)} GNOT, {first} receives it. If it misses or is cancelled, come back to this page and take your pledge back.</div>
          <SealPrompt fanHasPage={phase.fanHasPage} />
          <div className="rules"><button type="button" className="ghost" onClick={onClose}>Back to the page</button></div>
        </div>
      ) : (
        <div className="sb">
          <Koban face={face} style={{ width: 80, display: "block", margin: "0 auto -2px" }} />
          <h2 className="st5">Back “{md(goal.title)}”</h2>
          <p>{gnot(goal.raisedUgnot)} of {gnot(goal.targetUgnot)} GNOT{left > 0 ? ` · ${gnot(left)} to go` : " · reached"} · until about {until}</p>
          <div className="plain">
            <b>All or nothing.</b> The hub, public code on gno.land, holds your GNOT. If the goal reaches {gnot(goal.targetUgnot)} GNOT by about {until}, {first} receives it. If it is missed or cancelled, you take all of it back from this page.
            {isTestnet() && " This is the gno.land testnet: GNOT here is test money."}
          </div>
          <WalletBar wallet={wallet} what="Backing a goal" />
          {account && (
            <>
              <div className="amts" role="group" aria-label="Amount">
                {PICKS.map((g) => (
                  <button key={g} type="button" aria-pressed={amount === String(g)} onClick={() => setAmount(String(g))}>
                    {g}<span className="vh"> </span><small>GNOT</small>
                  </button>
                ))}
              </div>
              <label className="pwyw">
                or any amount
                <input type="text" inputMode="decimal" value={PICKS.some((g) => String(g) === amount) ? "" : amount} placeholder={amount} aria-label="Any amount in GNOT" onChange={(e) => setAmount(decimalInput(e.target.value))} />
                GNOT
              </label>
              <input type="text" value={message} maxLength={LIMITS.message} placeholder="Add a public message (optional)" aria-label="Public message" onChange={(e) => setMessage(e.target.value)} />
              {check && !check.ok && <Problem reason={check.reason} />}
              {check?.ok && (
                <div className="plain">
                  The hub holds <b>{gnot(check.ugnot)} GNOT</b> for this goal. All or nothing: reached, it goes to {name}; missed or cancelled, you take it back. Network fee and storage usually about {gnot(pledgeUsualUgnot(known.newSupporter, known.firstPledge, msg))} GNOT; at most {gnot(check.ugnot + pledgeCostUgnot(known.newSupporter, known.firstPledge, msg))} GNOT leaves your wallet in all.
                </div>
              )}
              <SendButton
                phase={phase}
                ready={!!check?.ok}
                label={check?.ok ? `Pledge ${gnot(check.ugnot)} GNOT` : "Pledge"}
                onSend={() => check?.ok && account && void pay([pledge(account.address, hub.owner, goal.id, check.ugnot, msg)], { spendUgnot: check.ugnot, storageBytes: storage.pledge(known.newSupporter, known.firstPledge, msg), memo: "noren pledge", precheck: () => goalTakesPledges(hub.owner, goal.id), shownUgnot: check.ugnot })}
              />
              <div className="rules">Backers wear {first}&apos;s 応援 seal while their pledge stands. The goal shows its number of backers and its largest pledge, so everyone sees how it was funded.</div>
            </>
          )}
        </div>
      )}
    </SheetShell>
  );
}
