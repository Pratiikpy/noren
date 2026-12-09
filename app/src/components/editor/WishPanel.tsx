"use client";

// The owner's wishlist: up to 10 things support buys, filled in order by the
// tips that arrive after the list is saved. Saved with one signature.

import { useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { storage } from "@/lib/costs";
import { gnot, LIMITS } from "@/lib/gno";
import { md } from "@/lib/text";
import { setWishes } from "@/lib/tx";
import type { HubPage } from "@/lib/views";
import { checkWishes, MAX_WISHES, WISH_ICONS, type WishDraft } from "@/lib/wishes";

import { Icon } from "../Sprite";
import { burstFrom, toast } from "../Toast";

function fromHub(hub: HubPage | null): WishDraft[] {
  return (hub?.wishes ?? []).map((w) => ({ name: md(w.name), icon: w.icon, cost: gnot(w.costUgnot) }));
}

export function WishPanel({ owner, hub, onChanged }: { owner: string; hub: HubPage | null; onChanged: () => void }) {
  const [list, setList] = useState<WishDraft[]>(() => fromHub(hub));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const check = checkWishes(list);
  const saved = fromHub(hub);
  const changed = JSON.stringify(list) !== JSON.stringify(saved);
  const progress = (hub?.wishes ?? []).some((w) => w.coveredUgnot > 0);

  const update = (i: number, patch: Partial<WishDraft>) => setList(list.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  async function save(el: HTMLElement) {
    if (!check.ok) return;
    setError("");
    setBusy(true);
    try {
      await send([setWishes(owner, check.encoded)], { storageBytes: storage.wishes(list.length, check.encoded), memo: "noren wishes" });
      toast(list.length ? "Wishlist saved" : "Wishlist cleared");
      burstFrom(el, 14);
      onChanged();
    } catch (e) {
      setError(e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!hub) return <p className="hint">Open your page first. Then you can add a wishlist here.</p>;

  return (
    <div>
      {list.length === 0 && <p className="hint">No wishes yet. Show fans what their support buys: a brush set, a print run, a new mic.</p>}
      {list.map((w, i) => (
        <div className="wrow" key={i}>
          <select className="inp" value={w.icon} aria-label={`Icon for wish ${i + 1}`} onChange={(e) => update(i, { icon: e.target.value })}>
            {WISH_ICONS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <span className="wico" aria-hidden="true"><Icon name={w.icon} /></span>
          <input className="inp" value={w.name} maxLength={LIMITS.wishName} placeholder="Brush set" aria-label={`Wish ${i + 1}`} onChange={(e) => update(i, { name: e.target.value })} />
          <input className="inp cost" inputMode="decimal" value={w.cost} placeholder="12" aria-label={`Cost of wish ${i + 1} in GNOT`} onChange={(e) => update(i, { cost: e.target.value.replace(/[^\d.]/g, "") })} />
          <button type="button" className="btn sm" aria-label={`Remove wish ${i + 1}`} onClick={() => setList(list.filter((_, j) => j !== i))}><Icon name="trash" /></button>
        </div>
      ))}
      {list.length < MAX_WISHES && (
        <button type="button" className="btn sm" onClick={() => setList([...list, { name: "", icon: "gift", cost: "" }])}>Add a wish</button>
      )}
      {!check.ok && list.length > 0 && <p className="hint" role="alert" style={{ color: "#9b2a22" }}>Wish {check.index + 1}: {check.reason}</p>}
      {changed && (
        <>
          {progress && <p className="hint">Saving starts the progress bars again from 0: tips from now on fill the new list in order.</p>}
          <button className="btn b-shu sm" type="button" disabled={!check.ok || busy} onClick={(e) => void save(e.currentTarget)}>
            {busy ? "Confirm in Adena…" : list.length ? "Save wishlist" : "Clear wishlist"}
          </button>
        </>
      )}
      {busy && <p className="hint" role="status">When Adena says the transaction was submitted, press Close there.</p>}
      {error && <p className="warnbox" role="alert">{error}</p>}
    </div>
  );
}
