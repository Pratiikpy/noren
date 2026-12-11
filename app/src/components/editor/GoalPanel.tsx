"use client";

// The owner's goal controls: start an all-or-nothing goal, cancel an open one,
// withdraw a reached one. Each is one signature; the hub enforces every rule,
// and goals.ts explains them before Adena opens.

import { useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { config } from "@/lib/config";
import { storage } from "@/lib/costs";
import { gnot, LIMITS, decimalInput } from "@/lib/gno";
import { checkGoalDraft, ownerGoalActions, type GoalDraft } from "@/lib/goals";
import { md } from "@/lib/text";
import { cancelGoal, setGoal, withdraw } from "@/lib/tx";
import type { HubPage } from "@/lib/views";

import { burstFrom, toast } from "../Toast";

type Busy = null | "set" | "cancel" | "withdraw";

export function GoalPanel({ owner, hub, onChanged }: { owner: string; hub: HubPage | null; onChanged: () => void }) {
  const [draft, setDraft] = useState<GoalDraft>({ title: "", target: "", days: "14" });
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState("");
  const goal = hub?.goal ?? null;
  const can = ownerGoalActions(goal);
  const check = checkGoalDraft(draft, config.blockSeconds);

  async function run(kind: Exclude<Busy, null>, el: HTMLElement) {
    setError("");
    setBusy(kind);
    try {
      if (kind === "set") {
        if (!check.ok) return;
        await send([setGoal(owner, check.title, check.targetUgnot, check.blocks)], { storageBytes: storage.goal(check.title), memo: "noren goal" });
        toast("Your goal is live");
        setDraft({ title: "", target: "", days: "14" });
      } else if (kind === "cancel") {
        await send([cancelGoal(owner)], { memo: "noren goal" });
        toast("Goal cancelled. Backers can take their pledges back.");
      } else {
        await send([withdraw(owner)], { memo: "noren goal" });
        toast(`${gnot(goal?.raisedUgnot ?? 0)} GNOT is on its way to your wallet`);
      }
      burstFrom(el, 16);
      onChanged();
    } catch (e) {
      setError(e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (!hub) {
    return <p className="hint">Open your page first. Then you can start a goal here.</p>;
  }

  return (
    <div>
      {goal && (
        <div className="plain" style={{ marginBottom: 12 }}>
          <b>{md(goal.title)}</b>: {gnot(goal.raisedUgnot)} of {gnot(goal.targetUgnot)} GNOT from {goal.backers} backer{goal.backers === 1 ? "" : "s"}.
          {goal.status === "open" && " Open for pledges."}
          {goal.status === "succeeded" && " Reached! You can withdraw it now."}
          {goal.status === "failed" && " It missed its target; backers can take their pledges back."}
          {goal.status === "cancelled" && " Cancelled; backers can take their pledges back."}
          {goal.status === "unclaimed" && " It reached its target but was not withdrawn within 30 days of its end, so backers can now take their pledges back."}
          {goal.status === "withdrawn" && " Funded and paid out to you."}
        </div>
      )}
      {can.canWithdraw && (
        <button className="btn b-shu sm" type="button" disabled={!!busy} onClick={(e) => void run("withdraw", e.currentTarget)}>
          {busy === "withdraw" ? "Confirm in Adena…" : `Withdraw ${gnot(goal?.raisedUgnot ?? 0)} GNOT`}
        </button>
      )}
      {can.canCancel && (
        <button className="btn sm" type="button" disabled={!!busy} onClick={(e) => void run("cancel", e.currentTarget)}>
          {busy === "cancel" ? "Confirm in Adena…" : "Cancel this goal"}
        </button>
      )}
      {can.canCancel && <p className="hint">Cancelling lets every backer take their pledge back. A reached goal can no longer be cancelled.</p>}
      {can.canSetNew && (
        <>
          <label className="f">Goal<input className="inp" value={draft.title} maxLength={LIMITS.goal} placeholder="New drawing tablet" onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
          <div className="r2">
            <label className="f">Target (GNOT)<input className="inp" inputMode="decimal" value={draft.target} placeholder="50" onChange={(e) => setDraft({ ...draft, target: decimalInput(e.target.value) })} /></label>
            <label className="f">Runs for (days)<input className="inp" inputMode="decimal" value={draft.days} onChange={(e) => setDraft({ ...draft, days: decimalInput(e.target.value) })} /></label>
          </div>
          {(draft.title || draft.target) && !check.ok && <p className="hint" role="alert" style={{ color: "#9b2a22" }}>{check.reason}</p>}
          <button className="btn b-shu sm" type="button" disabled={!check.ok || !!busy} onClick={(e) => void run("set", e.currentTarget)}>
            {busy === "set" ? "Confirm in Adena…" : "Start this goal"}
          </button>
          <p className="hint">All or nothing. Reach the target and you withdraw it; miss it and every backer takes their pledge back, enforced by the hub&apos;s public code.</p>
        </>
      )}
      {busy && <p className="hint" role="status">Approve in Adena. You can close its window once it says the transaction was sent.</p>}
      {error && <p className="warnbox" role="alert">{error}</p>}
    </div>
  );
}
