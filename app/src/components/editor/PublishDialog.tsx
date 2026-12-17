"use client";

import { refreshPage } from "@/app/actions";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { send, WalletError, networkName } from "@/lib/adena";
import { balanceUgnot, getHomeFields, getHomeSource, getHubPage, isRedeployPending, registerPriceUgnot } from "@/lib/chain";
import { isCurrentTemplate } from "@/lib/home-source";
import { config, isTestnet } from "@/lib/config";
import { gnot } from "@/lib/gno";
import { depositUgnot, STORAGE, storage } from "@/lib/costs";
import { carryMessages, carryStorageBytes, type Carry } from "@/lib/carry";
import { claimMessages, openPage, setBlocks, setCard, publish } from "@/lib/tx";
import { sendWithSession, SessionError } from "@/lib/session";

import { Koban, type Face } from "../Koban";
import { burstFrom, toast } from "../Toast";
import { useModal } from "../useModal";

import { toContent, toSettings, type Draft } from "./draft";
import type { HomeContent } from "@/lib/home-source";

export type PublishPlan = {
  /** claim: deploy a new home; upgrade: redeploy an older one on the current
   *  template; edit: publish content to a current home. */
  mode: "claim" | "upgrade" | "edit";
  owner: string;
  register: string | null;
  namespace: string;
  homePath: string;
  draft: Draft;
  /** The page content as published before this change, to estimate what an edit adds. */
  previous?: HomeContent | null;
  /** Edit mode only: the hub settings (unit, price, thanks, listing) changed and must be sent too. */
  settingsChanged: boolean;
  /** The card other realms show changes (hub v4 SetCard), or was never set. */
  cardChanged: boolean;
  /** The hidden blocks changed (home SetBlocks, ADR-34). */
  blocksChanged: boolean;
  /** Edit mode only: quick edits are on, so content can be signed without Adena (F5). */
  quick: boolean;
  /** A page moving from an earlier hub: its wishlist and paid links, set in the same signature (ADR-28). */
  carry: Carry | null;
};

function labelsFor(plan: PublishPlan, quick: boolean): string[] {
  if (quick) return ["Signing with your quick-edit key", "Saving on chain"];
  return [
    `Switch Adena to ${networkName()}`,
    ...(plan.register ? [`Register ${plan.register}`] : []),
    plan.mode === "claim" ? "Approve your page: one signature" : plan.mode === "upgrade" ? "Approve the update: one signature" : "Approve your changes: one signature",
    plan.mode === "edit" ? "Saving on chain" : "Going live: gno.land checks new code (about a minute)",
  ];
}

type StepState = "todo" | "now" | "ok" | "bad";

/** How long to wait for onyx's package approver to enable a new page. */
const LIVE_TIMEOUT_MS = 180_000;

/** Each step's state in words, beside the CSS marks. */
const STEP_STATE: Record<string, string> = { todo: ", waiting", now: ", in progress", ok: ", done", bad: ", stopped" };

export function PublishDialog({ plan, onClose, onDone }: { plan: PublishPlan; onClose: (sent: boolean) => void; onDone: (p: PublishPlan, o: { cardBehind: boolean }) => void }) {
  // The quick-edit key reaches only the home realm (ADR-10), so the card on
  // the hub follows a quick edit with its own approval (ADR-35).
  const [quick, setQuick] = useState(plan.mode === "edit" && plan.quick && !plan.settingsChanged);
  /** The card still shows the old header after a quick edit: idle, sending, done, failed. */
  const [card, setCardState] = useState<"none" | "behind" | "sending" | "done" | "failed">("none");
  /** Why a quick edit moved over to Adena, kept on screen while Adena is open. */
  const [notice, setNotice] = useState("");
  const labels = labelsFor(plan, quick);
  const [steps, setSteps] = useState<StepState[]>(labels.map((_, i) => (i === 0 ? "now" : "todo")));
  const [error, setError] = useState("");
  const [face, setFace] = useState<Face>("normal");
  const [live, setLive] = useState(false);
  const [qr, setQr] = useState("");
  const [tx, setTx] = useState("");
  /** The claim or move went out, but gno.land's approver parked the code: re-send only the code. */
  const [resendCode, setResendCode] = useState(false);
  /** Mainnet: the code went out and gno.land's approver is reviewing it; the page goes live by itself. */
  const [review, setReview] = useState(false);
  const close = () => onClose(!!tx);
  const ran = useRef(false);
  const cat = useRef<HTMLSpanElement>(null);

  const appUrl = `${typeof window === "undefined" ? "" : window.location.origin}/${plan.namespace}`;
  const gnowebUrl = `${config.gnowebUrl}/u/${plan.namespace}`;

  async function run(useQuick = quick, onlyWait = false) {
    setError("");
    setFace("normal");
    const runLabels = labelsFor(plan, useQuick);
    const mark = (i: number, s: StepState) => setSteps((prev) => prev.map((v, j) => (j === i ? s : j === i + 1 && s === "ok" ? "now" : v)));
    const approveIndex = runLabels.length - 2;
    const liveIndex = runLabels.length - 1;
    try {
      setSteps(runLabels.map((_, i) => (i === 0 ? "now" : "todo")));
      const content = toContent(plan.draft);
      const settings = toSettings(plan.draft);
      // An edit grows storage only by what it adds over the page as published.
      const contentBytes = storage.publish(Object.values(content).join(""), plan.previous ? Object.values(plan.previous).join("") : undefined);
      let hash = tx;
      if (onlyWait) {
        // Already sent: only look at the chain again; nothing is signed or paid.
        setSteps(runLabels.map((_, i) => (i < liveIndex ? "ok" : "now")));
      } else if (useQuick) {
        try {
          hash = await sendWithSession(plan.owner, plan.homePath, [{ func: "Publish", args: [content.name, content.bio, content.avatar, content.theme, content.links, content.social, content.layout] }, ...(plan.blocksChanged ? [{ func: "SetBlocks", args: [content.hidden] }] : [])], {
            storageBytes: contentBytes,
            memo: "noren quick edit",
            landed: async () => JSON.stringify(await getHomeFields(plan.homePath)) === JSON.stringify(content),
          });
          if (plan.cardChanged) setCardState("behind");
        } catch (e) {
          // Expired, revoked or out of today's budget: the same edit goes
          // through Adena instead, so the owner never loses it.
          if (!(e instanceof SessionError) || e.kind === "failed") throw e;
          setNotice(e.message);
          setQuick(false);
          return run(false);
        }
      } else {
        const carried = plan.carry ? carryMessages(plan.owner, plan.carry) : [];
        // Registering a name costs what r/sys/namereg says now (free today; governance can change it).
        const registers = plan.mode !== "edit" && !!plan.register && !resendCode;
        const namePrice = registers ? await registerPriceUgnot() : 0;
        const messages = [
          ...(plan.mode !== "edit"
            ? claimMessages({
                owner: plan.owner,
                namespace: plan.namespace,
                // A parked code is re-sent alone: the name and the hub page already exist on chain.
                register: registers,
                registerPriceUgnot: namePrice,
                content,
                settings,
                withSettings: !resendCode && (plan.mode === "claim" || plan.settingsChanged),
              })
            : [publish(plan.owner, plan.homePath, content), ...(plan.blocksChanged ? [setBlocks(plan.owner, plan.homePath, content.hidden)] : []), ...(plan.settingsChanged ? [openPage(plan.owner, settings)] : []), ...(plan.cardChanged ? [setCard(plan.owner, content)] : [])]),
          ...(resendCode ? [] : carried),
        ];
        const carriedBytes = plan.carry ? carryStorageBytes(plan.carry) : 0;
        // The network switch happens inside send; the register is part of the
        // same signature, so both steps complete when Adena returns.
        mark(0, "ok");
        for (let i = 1; i < approveIndex; i++) mark(i, "ok");
        const baseBytes = plan.mode === "edit" ? contentBytes : plan.mode === "upgrade" ? storage.upgrade(Object.values(content).join(""), cardTextOf(content)) : storage.claim(!!plan.register && !resendCode, Object.values(content).join(""), cardTextOf(content));
        const cardText = cardTextOf(content);
        // A claim or a move counts the card in its estimate; an edit adds its change.
        const cardBytes = plan.mode === "edit" && plan.cardChanged ? storage.card(false, cardText) : 0;
        hash = await send(messages, { spendUgnot: namePrice, storageBytes: baseBytes + carriedBytes + cardBytes, memo: "noren publish" });
      }
      setTx(hash);
      mark(approveIndex, "ok");
      try {
        await waitLive(plan, content);
      } catch (e) {
        if (e instanceof ParkedCode) setResendCode(true);
        if (e instanceof InReview) {
          setReview(true);
          setFace("happy");
          void refreshPage(plan.namespace, plan.owner).catch(() => undefined);
          onDone(plan, { cardBehind: false });
          return;
        }
        throw e;
      }
      mark(liveIndex, "ok");
      setLive(true);
      setFace("happy");
      setQr(await (await import("qrcode")).toDataURL(gnowebUrl, { margin: 1, width: 168, color: { dark: "#2a2440", light: "#ffffff" } }));
      burstFrom(cat.current, 22);
      // The page's reads are cached for a few seconds on the server: expire them so "See my page" shows this publish.
      void refreshPage(plan.namespace, plan.owner).catch(() => undefined);
      onDone(plan, { cardBehind: useQuick && plan.cardChanged });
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

  const box = useRef<HTMLDivElement>(null);
  useModal(box, { onClose: close, canClose: live || review || !!error });

  return (
    <div className="pubm" role="presentation">
      <div className="pubc" role="dialog" aria-modal="true" aria-labelledby="pubm-h" tabIndex={-1} ref={box}>
        <span ref={cat} style={{ width: 104, display: "block", margin: "-66px auto 0" }}><Koban face={face} /></span>
        <h3 id="pubm-h">{live ? "できた! Done!" : review ? "Sent! Now in gno.land's review" : error ? (tx ? "Sent, but not live yet" : "Nothing was sent") : plan.mode === "claim" ? "Opening your page…" : "Publishing…"}</h3>
        <ol className="steps2">
          {labels.map((l, i) => (
            <li key={l} className={steps[i] === "todo" ? "" : steps[i]} aria-current={steps[i] === "now" ? "step" : undefined}>
              {l}
              {/* The tick, spinner and cross are drawn in CSS; say the same in words for screen readers. */}
              <span className="vh">{STEP_STATE[steps[i]]}</span>
            </li>
          ))}
        </ol>
        {notice && !live && <p className="pnote" role="status"><b>{notice}</b></p>}
        {!live && !error && !tx && (
          <p className="pnote" role="status">
            {quick ? "No wallet window this time: your quick-edit key signs this edit to your page." : "Approve in the Adena window. Once it says the transaction was sent, you can close it; your page goes live here."}
          </p>
        )}
        {error && (
          <div style={{ marginTop: 14 }}>
            <p className="warnbox" role="alert">{error}</p>
            {/insufficient|holds/i.test(error) && <p className="pnote"><a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Get test GNOT from the faucet ↗</a></p>}
            <div className="pbtns">
              {tx && !resendCode ? (
                <button className="btn b-shu sm" type="button" onClick={() => void run(quick, true)}>Check again</button>
              ) : (
                <button className="btn b-shu sm" type="button" onClick={() => void run()}>{resendCode ? "Send the code again" : "Try again"}</button>
              )}
              <button className="btn sm" type="button" onClick={close}>Back to editing</button>
            </div>
          </div>
        )}
        {review && (
          <div style={{ marginTop: 14 }}>
            <p className="pnote" role="status">
              Your transaction went through and your page is saved on gno.land. Mainnet reviews the code of every new page before switching it
              on, which usually takes about an hour. {plan.mode === "claim" ? "It goes live by itself" : "Your page keeps working meanwhile, and the new version goes live by itself"}: you don&apos;t need to send anything again.
            </p>
            <div className="pbtns">
              <Link className="btn b-shu sm" href={`/${plan.namespace}`}>See my page</Link>
              <a className="btn sm" href={`https://gpas.gno.land/?path=${encodeURIComponent(plan.homePath)}`} target="_blank" rel="noopener noreferrer">Follow the review ↗</a>
              <button className="btn sm" type="button" onClick={close}>Back to editing</button>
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
              <button className="btn sm" type="button" onClick={close}>Keep editing</button>
            </div>
            {card !== "none" && (
              <div className="carry" role="status" style={{ marginTop: 12 }}>
                {card === "done" ? (
                  <><b>Your card is up to date</b>, so other projects show your new name and photo too.</>
                ) : (
                  <>
                    <b>One more step for your card.</b> Other projects on gno.land show your page&apos;s card from the Noren hub, which your quick-edit key can&apos;t reach. It still shows your previous name, bio or photo until you approve this once in Adena.
                    {card === "failed" && <span className="hint" role="alert"> That didn&apos;t go through; try again.</span>}
                    <div className="pbtns" style={{ marginTop: 8 }}>
                      <button className="btn b-shu sm" type="button" disabled={card === "sending"} onClick={() => {
                        setCardState("sending");
                        send([setCard(plan.owner, toContent(plan.draft))], { storageBytes: storage.card(false, cardTextOf(toContent(plan.draft))), memo: "noren card" })
                          .then(() => setCardState("done"), () => setCardState("failed"));
                      }}>{card === "sending" ? "Confirm in Adena…" : "Update my card"}</button>
                    </div>
                  </>
                )}
              </div>
            )}
            <p className="pnote">Tips already work. They go straight to your wallet. {tx && <>Transaction <code className="mono">{tx.slice(0, 10)}…</code></>}</p>
            <p className="pnote" style={{ fontSize: 12 }}>Also at <a href={appUrl}>{appUrl.replace(/^https?:\/\//, "")}</a></p>
          </div>
        )}
      </div>
    </div>
  );
}

/** gno.land's approver did not enable the new code; only re-sending the code helps. */
class ParkedCode extends Error {}

/** Mainnet: gno.land's approver is reviewing the new code (about an hour); nothing to re-send. */
class InReview extends Error {}

/** How soon a mainnet publish checks whether its code went into review instead of waiting it out. */
const REVIEW_CHECK_MS = 12_000;

/** Waits until the chain shows the page: the home realm holds the content and the hub knows it. */
async function waitLive(plan: PublishPlan, content: ReturnType<typeof toContent>): Promise<void> {
  const start = Date.now();
  let unreachable = true;
  while (Date.now() - start < LIVE_TIMEOUT_MS) {
    // On mainnet new code is reviewed for about an hour (gpas.gno.land) rather
    // than enabled in seconds, so a publish whose code is parked reports that
    // at once instead of waiting out the timeout and asking for a re-send.
    if (!isTestnet() && plan.mode !== "edit" && Date.now() - start > REVIEW_CHECK_MS && (await isRedeployPending(plan.homePath).catch(() => false))) {
      const code = depositUgnot(STORAGE.homeCode);
      const held = await balanceUgnot(plan.owner).catch(() => code);
      if (held >= code) throw new InReview();
    }
    try {
      const [fields, hub, source] = await Promise.all([
        getHomeFields(plan.homePath),
        getHubPage(plan.owner),
        plan.mode === "edit" ? Promise.resolve("") : getHomeSource(plan.homePath),
      ]);
      // A redeploy is live only once the chain serves the new source; until
      // then the previous version keeps answering.
      const codeLive = plan.mode === "edit" || isCurrentTemplate(source, plan.namespace, plan.owner);
      unreachable = false;
      const same = !!fields && (Object.keys(content) as (keyof typeof content)[]).every((k) => (fields[k] ?? "") === content[k]);
      if (same && hub && codeLive) return;
    } catch {
      /* the node can lag a block behind, or not answer; keep waiting */
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (plan.mode !== "edit" && (await isRedeployPending(plan.homePath).catch(() => false))) {
    // gno.land takes the code's storage deposit when it enables it; a wallet
    // that cannot pay it leaves the code parked (ADR-19).
    const code = depositUgnot(STORAGE.homeCode);
    const held = await balanceUgnot(plan.owner).catch(() => code);
    if (held < code) {
      throw new ParkedCode(`Your transaction went through, but gno.land needs about ${gnot(code)} GNOT in your wallet to switch on your page's code, and it holds ${gnot(held)} GNOT. Add GNOT (the testnet faucet is free), then press Send the code again.`);
    }
    throw new ParkedCode("The transaction went through, but gno.land's approver didn't switch your page to the new code, so it won't look again by itself. Press Send the code again: it costs only the network fee, and your page keeps working meanwhile.");
  }
  if (unreachable) throw new Error("The transaction was sent, but Noren couldn't reach gno.land to confirm it. You don't need to pay again: press Check again in a minute.");
  throw new Error("The transaction went through, but gno.land hasn't shown the change yet. It usually takes a minute: press Check again. You don't need to pay again.");
}

/** The text the card stores, for its storage estimate. */
function cardTextOf(c: { name: string; bio: string; avatar: string; theme: string; social: string }): string {
  return c.name + c.bio + c.avatar + c.theme + c.social;
}
