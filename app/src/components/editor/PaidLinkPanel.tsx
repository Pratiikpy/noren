"use client";

// The owner's paid links. Adding one takes two approvals in Adena: a
// signature (no funds) that proves to the Noren server this is the page's
// owner, so it seals the URL; then the transaction that puts the link's label,
// price and hash on chain. The URL itself never goes on chain.

import { useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { storage } from "@/lib/costs";
import { gnot, LIMITS, parseGnot, decimalInput } from "@/lib/gno";
import { checkPaidLinkDraft, linkId, openPaidLink, storePaidLink, type PaidLinkDraft } from "@/lib/paid-links";
import { md } from "@/lib/text";
import { removePaidLink, setPaidLink } from "@/lib/tx";
import type { HubPage } from "@/lib/views";

import { Icon } from "../Sprite";
import { burstFrom, toast } from "../Toast";

const EMPTY: PaidLinkDraft = { label: "", url: "", price: "" };

export function PaidLinkPanel({ owner, hub, onChanged }: { owner: string; hub: HubPage | null; onChanged: () => void }) {
  const [draft, setDraft] = useState<PaidLinkDraft>(EMPTY);
  const [step, setStep] = useState<"" | "sign" | "send" | "remove">("");
  const [error, setError] = useState("");
  const links = hub?.paidLinks ?? [];
  const problem = checkPaidLinkDraft(draft, links.length);

  async function add(el: HTMLElement) {
    if (problem) return;
    setError("");
    const label = draft.label.trim();
    const price = parseGnot(draft.price) ?? 0;
    const id = linkId(label, links.map((l) => l.id));
    try {
      setStep("sign");
      const hash = await storePaidLink(owner, id, draft.url.trim());
      setStep("send");
      await send([setPaidLink(owner, id, label, price, hash)], { storageBytes: storage.paidLink(label), memo: "noren paid link" });
      toast("Paid link added");
      burstFrom(el, 14);
      setDraft(EMPTY);
      onChanged();
    } catch (e) {
      setError(e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setStep("");
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      setStep("remove");
      await send([removePaidLink(owner, id)], { memo: "noren paid link" });
      toast("Paid link removed");
      onChanged();
    } catch (e) {
      setError(e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setStep("");
    }
  }

  async function check(id: string) {
    try {
      window.open(await openPaidLink(owner, owner, id), "_blank", "noopener,noreferrer");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't open the link.", "worried");
    }
  }

  if (!hub) return <p className="hint">Open your page first. Then you can sell links here.</p>;

  return (
    <div>
      {links.length === 0 && <p className="hint">Sell access to a file, a video or a pack: fans pay once and the link opens for their wallet only.</p>}
      <div className="ll">
        {links.map((l) => (
          <div className="li" key={l.id}>
            <span><Icon name="lock" /></span>
            <span className="t">{md(l.label)}<small>{gnot(l.priceUgnot)} GNOT · {l.unlocks} unlock{l.unlocks === 1 ? "" : "s"}</small></span>
            <span className="ops">
              <button type="button" aria-label={`Open ${md(l.label)}`} title="Open it yourself" disabled={!!step} onClick={() => void check(l.id)}><Icon name="unlock" /></button>
              <button type="button" aria-label={`Remove ${md(l.label)}`} disabled={!!step} onClick={() => void remove(l.id)}><Icon name="trash" /></button>
            </span>
          </div>
        ))}
      </div>
      {links.length < 10 && (
        <>
          <label className="f">Label fans see<input className="inp" value={draft.label} maxLength={LIMITS.label} placeholder="Sample pack" onChange={(e) => setDraft({ ...draft, label: e.target.value })} /></label>
          <div className="r2">
            <label className="f">Link (kept secret)<input className="inp" value={draft.url} placeholder="https://" onChange={(e) => setDraft({ ...draft, url: e.target.value })} /></label>
            <label className="f">Price (GNOT)<input className="inp" inputMode="decimal" value={draft.price} placeholder="3" onChange={(e) => setDraft({ ...draft, price: decimalInput(e.target.value) })} /></label>
          </div>
          {(draft.label || draft.url || draft.price) && problem && <p className="hint" role="alert" style={{ color: "#9b2a22" }}>{problem}</p>}
          <button className="btn b-shu sm" type="button" disabled={!!problem || !!step} onClick={(e) => void add(e.currentTarget)}>
            {step === "sign" ? "Sign in Adena (no funds move)…" : step === "send" ? "Approve the link in Adena…" : "Add paid link"}
          </button>
          <p className="hint">Two approvals: a signature that proves you own this page, so Noren stores the link&apos;s address privately; then the transaction that lists it. The address never goes on chain, and each fan pays once.</p>
        </>
      )}
      {step === "send" || step === "remove" ? <p className="hint" role="status">Approve in Adena. You can close its window once it says the transaction was sent.</p> : null}
      {error && <p className="warnbox" role="alert">{error}</p>}
    </div>
  );
}
