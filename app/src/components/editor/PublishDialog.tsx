"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";

import { send, WalletError, networkName } from "@/lib/adena";
import { balanceUgnot, getHomeFields, getHomeSource, getHubPage, isRedeployPending } from "@/lib/chain";
import { isCurrentTemplate } from "@/lib/home-source";
import { config } from "@/lib/config";
import { gnot } from "@/lib/gno";
import { depositUgnot, STORAGE, storage } from "@/lib/costs";
import { claimMessages, openPage, publish } from "@/lib/tx";

import { Koban, type Face } from "../Koban";
import { burstFrom, toast } from "../Toast";

import { toContent, toSettings, type Draft } from "./draft";

export type PublishPlan = {
  /** claim: deploy a new home; upgrade: redeploy an older one on the current
   *  template; edit: publish content to a current home. */
  mode: "claim" | "upgrade" | "edit";
  owner: string;
  register: string | null;
  namespace: string;
  homePath: string;
  draft: Draft;
};

type StepState = "todo" | "now" | "ok" | "bad";

/** How long to wait for onyx's package approver to enable a new page. */
const LIVE_TIMEOUT_MS = 180_000;

export function PublishDialog({ plan, onClose, onDone }: { plan: PublishPlan; onClose: () => void; onDone: (p: PublishPlan) => void }) {
  const labels = [
    `Switch Adena to ${networkName()}`,
    ...(plan.register ? [`Register ${plan.register} (free)`] : []),
    plan.mode === "claim" ? "Approve your page: one signature" : plan.mode === "upgrade" ? "Approve the update: one signature" : "Approve your changes: one signature",
    plan.mode === "edit" ? "Saving on chain" : "Going live: gno.land checks new code (about a minute)",
  ];
  const [steps, setSteps] = useState<StepState[]>(labels.map((_, i) => (i === 0 ? "now" : "todo")));
  const [error, setError] = useState("");
  const [face, setFace] = useState<Face>("normal");
  const [live, setLive] = useState(false);
  const [qr, setQr] = useState("");
  const [tx, setTx] = useState("");
  const ran = useRef(false);
  const cat = useRef<HTMLSpanElement>(null);

  const appUrl = `${typeof window === "undefined" ? "" : window.location.origin}/${plan.namespace}`;
  const gnowebUrl = `${config.gnowebUrl}/u/${plan.namespace}`;

  async function run() {
    setError("");
    setFace("normal");
    const mark = (i: number, s: StepState) => setSteps((prev) => prev.map((v, j) => (j === i ? s : j === i + 1 && s === "ok" ? "now" : v)));
    const approveIndex = labels.length - 2;
    const liveIndex = labels.length - 1;
    try {
      setSteps(labels.map((_, i) => (i === 0 ? "now" : "todo")));
      const content = toContent(plan.draft);
      const settings = toSettings(plan.draft);
      const messages =
        plan.mode !== "edit"
          ? claimMessages({ owner: plan.owner, namespace: plan.namespace, register: !!plan.register, content, settings })
          : [publish(plan.owner, plan.homePath, content), openPage(plan.owner, settings)];
      // The network switch happens inside send; the register is part of the
      // same signature, so both steps complete when Adena returns.
      mark(0, "ok");
      for (let i = 1; i < approveIndex; i++) mark(i, "ok");
      const hash = await send(messages, { storageBytes:
          plan.mode === "edit"
            ? storage.publish(Object.values(content).join(""))
            : plan.mode === "upgrade"
              ? storage.upgrade()
              : storage.claim(!!plan.register), memo: "noren publish" });
      setTx(hash);
      mark(approveIndex, "ok");
      await waitLive(plan, content.name);
      mark(liveIndex, "ok");
      setLive(true);
      setFace("happy");
      setQr(await QRCode.toDataURL(gnowebUrl, { margin: 1, width: 168, color: { dark: "#2a2440", light: "#ffffff" } }));
      burstFrom(cat.current, 22);
      onDone(plan);
    } catch (e) {
      setFace("worried");
      setSteps((prev) => prev.map((v) => (v === "now" ? "bad" : v)));
      setError(e instanceof WalletError ? e.message : e instanceof Error ? e.message : "Something went wrong.");
    }
  }

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    void run();
    // run reads only the plan, which does not change while the dialog is open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (live || error) && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [live, error, onClose]);

  return (
    <div className="pubm" role="presentation">
      <div className="pubc" role="dialog" aria-modal="true" aria-labelledby="pubm-h">
        <span ref={cat} style={{ width: 104, display: "block", margin: "-66px auto 0" }}><Koban face={face} /></span>
        <h3 id="pubm-h">{live ? "できた! Done!" : error ? "Nothing changed" : plan.mode === "claim" ? "Opening your page…" : "Publishing…"}</h3>
        <ol className="steps2">
          {labels.map((l, i) => (
            <li key={l} className={steps[i] === "todo" ? "" : steps[i]}>{l}</li>
          ))}
        </ol>
        {!live && !error && !tx && (
          <p className="pnote" role="status">Approve in the Adena window. When it says the transaction was submitted, press Close there and your page goes live here.</p>
        )}
        {error && (
          <div style={{ marginTop: 14 }}>
            <p className="warnbox" role="alert">{error}</p>
            {/insufficient|holds/i.test(error) && <p className="pnote"><a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Get test GNOT from the faucet ↗</a></p>}
            <div className="pbtns">
              <button className="btn b-shu sm" type="button" onClick={() => void run()}>Try again</button>
              <button className="btn sm" type="button" onClick={onClose}>Back to editing</button>
            </div>
          </div>
        )}
        {live && (
          <div className="live">
            <div className="bigt">{plan.mode === "claim" ? "Your page is open" : "Your changes are live"}</div>
            <div className="purl">gno.land/u/{plan.namespace}</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <div className="qrbox"><img src={qr} alt="QR code for your page" width={168} height={168} /></div>}
            <div className="pbtns">
              <button className="btn b-shu sm" type="button" onClick={() => navigator.clipboard.writeText(gnowebUrl).then(() => toast("Link copied!"), () => toast(gnowebUrl))}>Copy link</button>
              <Link className="btn sm" href={`/${plan.namespace}`}>See my page</Link>
              <a className="btn sm" href={gnowebUrl} target="_blank" rel="noopener noreferrer">On gno.land ↗</a>
              <button className="btn sm" type="button" onClick={onClose}>Keep editing</button>
            </div>
            <p className="pnote">Tips already work. They go straight to your wallet. {tx && <>Transaction <code className="mono">{tx.slice(0, 10)}…</code></>}</p>
            <p className="pnote" style={{ fontSize: 12 }}>Also at <a href={appUrl}>{appUrl.replace(/^https?:\/\//, "")}</a></p>
          </div>
        )}
      </div>
    </div>
  );
}

/** Waits until the chain shows the page: the home realm answers and the hub knows it. */
async function waitLive(plan: PublishPlan, expectedName: string): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < LIVE_TIMEOUT_MS) {
    try {
      const [fields, hub, source] = await Promise.all([
        getHomeFields(plan.homePath),
        getHubPage(plan.owner),
        plan.mode === "edit" ? Promise.resolve("") : getHomeSource(plan.homePath),
      ]);
      // A redeploy is live only once the chain serves the new source; until
      // then the previous version keeps answering.
      const codeLive = plan.mode === "edit" || isCurrentTemplate(source, plan.namespace, plan.owner);
      if (fields && fields.name === expectedName && hub && codeLive) return;
    } catch {
      /* the node can lag a block behind; keep waiting */
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (plan.mode !== "edit" && (await isRedeployPending(plan.homePath).catch(() => false))) {
    // gno.land takes the code's storage deposit when it enables it; a wallet
    // that cannot pay it leaves the code parked (ADR-19).
    const code = depositUgnot(STORAGE.homeCode);
    const held = await balanceUgnot(plan.owner).catch(() => code);
    if (held < code) {
      throw new Error(`Your transaction went through, but gno.land needs about ${gnot(code)} GNOT in your wallet to switch on your page's code, and it holds ${gnot(held)} GNOT. Add GNOT (the testnet faucet is free), then press Try again.`);
    }
    throw new Error("The transaction went through, but gno.land's approver didn't switch your page to the new code, so it won't look again by itself. Press Try again to send it once more: it costs only the network fee, and your page keeps working meanwhile.");
  }
  throw new Error("The transaction went through, but gno.land hasn't enabled the page yet. It usually takes a minute; refresh this page in a little while.");
}
