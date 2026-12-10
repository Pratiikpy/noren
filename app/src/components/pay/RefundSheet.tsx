"use client";

// A backer takes their pledge back from a goal that missed its target or was
// cancelled. The hub pays it back in full; nobody, the owner included, has
// to do anything first.

import { refundAvailable } from "@/lib/prechecks";
import { useEffect, useState } from "react";

import { pledgeOf } from "@/lib/chain";
import { gnot } from "@/lib/gno";
import { canRefund } from "@/lib/goals";
import { md } from "@/lib/text";
import { refund } from "@/lib/tx";
import type { Goal, HubPage } from "@/lib/views";

import { Koban } from "../Koban";

import { SendButton, SheetShell, TxLink, usePayment, WalletBar, type Wallet } from "./Sheet";

export function RefundSheet({ hub, goal, wallet, onClose, onPaid }: { hub: HubPage; goal: Goal; wallet: Wallet; onClose: () => void; onPaid: () => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const { phase, face, pay } = usePayment(wallet, onPaid);
  const account = wallet.state.status === "connected" ? wallet.state.account : null;

  useEffect(() => {
    if (!account) return;
    let gone = false;
    pledgeOf(hub.owner, goal.id, account.address).then((n) => !gone && setHeld(n), () => !gone && setHeld(0));
    return () => {
      gone = true;
    };
  }, [account, hub.owner, goal.id]);

  const why = goal.status === "cancelled" ? "The owner cancelled this goal" : goal.status === "unclaimed" ? "The owner never withdrew this goal" : "This goal missed its target";

  return (
    <SheetShell label="Take your pledge back" busy={phase.kind === "sending"} onClose={onClose}>
      {phase.kind === "done" ? (
        <div className="done">
          <Koban face="happy" style={{ width: 110, display: "block", margin: "0 auto" }} />
          <h2 className="st5">Your pledge is back</h2>
          <p>{gnot(phase.ugnot)} GNOT returned to your wallet · <TxLink hash={phase.hash} /></p>
          <div className="rules"><button type="button" className="ghost" onClick={onClose}>Back to the page</button></div>
        </div>
      ) : (
        <div className="sb">
          <Koban face={face === "normal" ? "worried" : face} style={{ width: 80, display: "block", margin: "0 auto -2px" }} />
          <h2 className="st5">Take your pledge back</h2>
          <p>{why}: “{md(goal.title)}”, {gnot(goal.raisedUgnot)} of {gnot(goal.targetUgnot)} GNOT.</p>
          <WalletBar wallet={wallet} what="Taking a pledge back" />
          {account && held === null && <div className="plain" role="status">Reading your pledge from the hub…</div>}
          {account && held !== null && !canRefund(goal, held) && (
            <div className="plain">This wallet has nothing held for this goal. If you backed it from another wallet, connect that one in Adena.</div>
          )}
          {account && held !== null && canRefund(goal, held) && (
            <>
              <div className="plain">The hub holds <b>{gnot(held)} GNOT</b> of yours for this goal. It comes back in full; you pay only the network fee. You keep your supporter seal.</div>
              <SendButton
                phase={phase}
                ready
                label={`Take back ${gnot(held)} GNOT`}
                onSend={() => void pay([refund(account.address, hub.owner, goal.id)], { spendUgnot: 0, storageBytes: 0, memo: "noren refund", precheck: () => refundAvailable(hub.owner, goal.id, account.address), shownUgnot: held })}
              />
            </>
          )}
        </div>
      )}
    </SheetShell>
  );
}
