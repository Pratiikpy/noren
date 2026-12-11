"use client";

// Studio (F22): the connected owner's page at a glance. Totals come from the
// hub on chain; history comes from the indexer and is shown only alongside a
// check that it agrees with the chain.

import Link from "next/link";
import { useEffect, useState } from "react";

import type { Activity } from "@/lib/activity";
import { getPreviousHubPage, resolvePage, type ResolvedPage } from "@/lib/chain";
import { config } from "@/lib/config";
import { onMobile } from "@/lib/device";
import { UNITS } from "@/lib/gno";
import { useWallet } from "@/lib/use-wallet";

import { QuickEdits } from "../editor/QuickEdits";
import { Koban } from "../Koban";
import { SendToComputer } from "../SendToComputer";
import { toast } from "../Toast";

import { AlertsPanel } from "./AlertsPanel";
import { ActivityList, Sources, Stats } from "./StudioPanels";

type History = { activity: Activity[]; supporters: number; onPage: number; names: Record<string, string>; check: { ok: boolean; problems: string[] }; readAt: number };

type Load =
  | { kind: "loading" }
  | { kind: "nopage" }
  | { kind: "error"; message: string }
  | { kind: "ready"; page: ResolvedPage; history: History; earlier: boolean };

function greeting(name: string): string {
  const h = new Date().getHours();
  const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name.split(/\s+/)[0]}` : part;
}

async function loadHistory(page: string): Promise<History> {
  const res = await fetch("/api/history", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page }) });
  const body = (await res.json().catch(() => ({}))) as History & { error?: string };
  if (!res.ok) throw new Error(body.error ?? "Couldn't read your page's history.");
  return body;
}

export function Studio() {
  const { state, connect } = useWallet();
  const address = state.status === "connected" ? state.account.address : "";
  return address ? <OwnerStudio key={address} address={address} /> : <Gate state={state.status} onConnect={() => connect().catch(() => toast("Adena didn't connect.", "worried"))} />;
}

/** What Studio shows, for someone who has not connected a wallet yet. */
const STUDIO_HAS = [
  "Supporters, the last 30 days and all-time, read from gno.land",
  "Your goal's progress, and where your GNOT came from",
  "Recent tips, pledges and unlocks, with a CSV export",
  "Tip alerts on Telegram or Discord",
  "Quick edits without a wallet window, and a share kit with a QR code",
];

function Gate({ state, onConnect }: { state: string; onConnect: () => void }) {
  return (
    <div className="empty" style={{ padding: "60px 20px" }}>
      <Koban face={state === "missing" ? "worried" : "normal"} style={{ width: 120, margin: "0 auto 10px" }} />
      {state === "checking" ? (
        <h1>Looking for Adena…</h1>
      ) : (
        <>
          <h1>{state === "missing" ? "Studio needs Adena" : "Your page's studio"}</h1>
          <span>
            {state === "missing" && onMobile()
              ? "Studio opens with the wallet that owns your page. Adena, the gno.land wallet, runs as a browser extension on a computer: open Studio there."
              : state === "missing"
              ? "Studio opens with the wallet that owns your page. Adena is the gno.land wallet: a browser extension, about 2 minutes to set up."
              : "Connect the wallet that owns your page. Looking at Studio signs nothing and moves no funds; alerts and quick edits ask for your approval when you change them."}
          </span>
          <ul className="studio-has">
            {STUDIO_HAS.map((x) => <li key={x}>{x}</li>)}
          </ul>
          <div className="studio-gate-actions">
            {state === "missing" && onMobile() ? (
              <SendToComputer title="My Noren studio" link={() => window.location.href} />
            ) : state === "missing" ? (
              <a className="btn b-shu" href="https://adena.app" target="_blank" rel="noopener noreferrer">Install Adena</a>
            ) : (
              <button className="btn b-shu" type="button" onClick={onConnect}>Connect Adena</button>
            )}
            <Link className="btn sm" href="/make">No page yet? Open one</Link>
          </div>
        </>
      )}
    </div>
  );
}

/** About how many days are left before a block height, in words. */
function daysLeft(blocks: number): string {
  const days = Math.max(1, Math.round((blocks * config.blockSeconds) / 86_400));
  return `about ${days} day${days === 1 ? "" : "s"} left`;
}

function OwnerStudio({ address }: { address: string }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [retry, setRetry] = useState(0);
  const [qr, setQr] = useState("");

  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const page = await resolvePage(address);
        if (gone) return;
        // A page that has not moved to the current hub yet still has its Studio, from the earlier hub.
        const earlier = page?.hub ? null : await getPreviousHubPage(address);
        if (gone) return;
        if (!page || !(page.hub || earlier)) return setLoad({ kind: "nopage" });
        const history = await loadHistory(address);
        if (gone) return;
        setLoad({ kind: "ready", page: page.hub ? page : { ...page, hub: earlier!.page }, history, earlier: !!earlier });
      } catch (e) {
        if (!gone) setLoad({ kind: "error", message: e instanceof Error ? e.message : "Couldn't read your page." });
        return;
      }
      // The QR code is a convenience: if it fails, Studio still shows.
      try {
        const page = await resolvePage(address).catch(() => null);
        const handle = page?.name || address;
        const data = await (await import("qrcode")).toDataURL(`${config.gnowebUrl}/u/${handle}`, { margin: 1, width: 168, color: { dark: "#2a2440", light: "#ffffff" } });
        if (!gone) setQr(data);
      } catch (e) {
        if (!gone) setLoad({ kind: "error", message: e instanceof Error ? e.message : "Couldn't read your page." });
      }
    })();
    return () => {
      gone = true;
    };
  }, [address, retry]);

  if (load.kind === "loading") return <p className="hint" style={{ textAlign: "center", padding: 40 }} role="status">Reading your page from gno.land…</p>;
  if (load.kind === "nopage") {
    return (
      <div className="empty" style={{ padding: "60px 20px" }}>
        <Koban style={{ width: 120, margin: "0 auto 10px" }} />
        <h1>No page for this wallet yet</h1>
        <span>Studio fills up once your page is open.</span>
        <div style={{ marginTop: 14 }}><Link className="btn b-shu" href="/make">Open my page</Link></div>
      </div>
    );
  }
  if (load.kind === "error") {
    return (
      <div className="empty" style={{ padding: "60px 20px" }} role="alert">
        <Koban face="worried" style={{ width: 120, margin: "0 auto 10px" }} />
        <h1>Studio couldn&apos;t load</h1>
        <span>{load.message}</span>
        <div style={{ marginTop: 14 }}><button className="btn sm" type="button" onClick={() => { setLoad({ kind: "loading" }); setRetry((n) => n + 1); }}>Try again</button></div>
      </div>
    );
  }

  const { page, history } = load;
  const hub = page.hub!;
  const handle = page.name || address;
  const gnoweb = `${config.gnowebUrl}/u/${handle}`;
  const unit = UNITS.find((u) => u.key === hub.unit)?.name ?? hub.unit;
  const g = hub.goal;
  const goal =
    g && (g.status === "open" || g.status === "succeeded")
      ? {
          title: g.title,
          pct: Math.min(100, Math.round((g.raisedUgnot / Math.max(1, g.targetUgnot)) * 100)),
          left:
            g.status === "succeeded"
              ? "reached, ready to collect"
              : g.deadline > hub.height
                ? daysLeft(g.deadline - hub.height)
                : "ended",
        }
      : null;

  return (
    <>
      <span className="k"><b>工房</b> studio · @{handle.length > 24 ? `${handle.slice(0, 10)}…${handle.slice(-4)}` : handle}</span>
      <h1 className="H2">{greeting(page.fields?.name ?? "")}</h1>
      {load.earlier && (
        <p className="carry" role="status" style={{ marginTop: 14 }}>
          Your page is still on an earlier Noren hub. <Link href="/make">Publish it once from the editor</Link> to move it; your history comes along.
        </p>
      )}
      {!history.check.ok && (
        <div className="warnbox" role="status" style={{ marginTop: 14 }}>
          gno.land&apos;s activity index is behind the chain, so the figures and activity below may be missing recent payments. The amounts on your page itself come straight from the chain.
          {history.check.problems.length > 0 && (
            <details style={{ marginTop: 6 }}>
              <summary>What doesn&apos;t match yet</summary>
              <ul>{history.check.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            </details>
          )}
        </div>
      )}
      <Stats acts={history.activity} supporterCount={history.supporters} onPage={history.onPage} now={history.readAt} goal={goal} behind={!history.check.ok} />
      <div className="cols">
        <Sources acts={history.activity} names={history.names} now={history.readAt} handle={handle} />
        <div className="pn">
          <h2>Share kit <span className="chip">print it, stick it</span></h2>
          <div className="kit">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="qrbox">{qr && <img src={qr} alt={`QR code for ${gnoweb}`} width={140} height={140} />}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              {/* The name moves to the next line whole; it wraps inside only if it alone is wider than the line. */}
              <b style={{ wordBreak: "normal", overflowWrap: "break-word" }}>
                {gnoweb.replace(/^https?:\/\//, "").replace(/\/u\/.*$/, "/u/")}
                <span style={{ display: "inline-block", maxWidth: "100%" }}>{gnoweb.replace(/^.*\/u\//, "")}</span>
              </b>
              <p>Put this QR on your stall, zine or stream. The link can&apos;t be redirected or shut down. The share link shows your card when you post it, then opens the same page.</p>
              <div className="row2" style={{ flexWrap: "wrap" }}>
                <button className="btn b-shu sm" type="button" onClick={() => navigator.clipboard.writeText(gnoweb).then(() => toast("Link copied!"), () => toast(gnoweb))}>Copy link</button>
                <button className="btn sm" type="button" title="Shows your card in chats and posts, then opens your page on gno.land" onClick={() => { const url = `${window.location.origin}/s/${handle}`; navigator.clipboard.writeText(url).then(() => toast("Share link copied: it shows your card in chats"), () => toast(url)); }}>Copy share link</button>
                <Link className="btn sm" href={`/${handle}`}>See my page</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="cols">
        <ActivityList acts={history.activity} names={history.names} now={history.readAt} unit={unit} />
        <div className="pn">
          <h2>Alerts &amp; keys</h2>
          <AlertsPanel owner={address} />
          <h2 style={{ borderTop: "1px solid var(--hair)" }}>Quick edits</h2>
          <div style={{ padding: "4px 18px 18px" }}>
            {page.fields ? <QuickEdits owner={address} homePath={page.homePath} onChange={noop} /> : <p className="hint">Quick edits need your page&apos;s home realm. Open it from the editor first.</p>}
          </div>
        </div>
      </div>
    </>
  );
}

function noop() {}
