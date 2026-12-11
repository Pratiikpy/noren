"use client";

// Quick edits (F5): one Adena approval, then content edits publish without a
// wallet window. The card says exactly what the key can do, the way the
// prototype's Studio key card does, reads its state from the chain, and always
// lists every session the chain holds for the owner, so a key on a lost or
// cleared browser can be switched off from here.

import { useEffect, useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { webPath } from "@/lib/config";
import { gnot } from "@/lib/gno";
import {
  abandonSession,
  chainSessions,
  confirmSession,
  DEFAULT_SESSION_DAYS,
  forgetLocal,
  prepareSession,
  waitForSessions,
  revokeAllSessionsMessage,
  revokeSessionMessage,
  SESSION_DAYS,
  SESSION_SPEND_UGNOT,
  sessionStatus,
  type ChainSession,
  type SessionStatus,
} from "@/lib/session";

import { Icon } from "../Sprite";
import { toast } from "../Toast";

function inDays(unixSeconds: number): string {
  const hours = (unixSeconds * 1000 - Date.now()) / 3_600_000;
  if (hours <= 0) return "expired";
  if (hours < 1) return "in under an hour";
  if (hours < 36) return `in ${Math.round(hours)} hours`;
  return `in ${Math.round(hours / 24)} days`;
}

function where(s: ChainSession): string {
  const paths = s.allowPaths.map((p) => p.replace(/^vm\/exec:gno\.land/, ""));
  return paths.length ? paths.join(", ") : "any path";
}

type View = { status: SessionStatus; sessions: ChainSession[] } | { error: string };

export function QuickEdits({ owner, homePath, onChange }: { owner: string; homePath: string; onChange: (on: boolean) => void }) {
  const [view, setView] = useState<View | null>(null);
  const [days, setDays] = useState<number>(DEFAULT_SESSION_DAYS);
  const [busy, setBusy] = useState(false);
  const [recheck, setRecheck] = useState(0);

  useEffect(() => {
    let gone = false;
    Promise.all([sessionStatus(owner, homePath), chainSessions(owner)]).then(
      ([status, sessions]) => {
        if (gone) return;
        setView({ status, sessions });
        onChange(status.kind === "on");
      },
      () => {
        if (gone) return;
        setView({ error: "Couldn't read quick edits from gno.land. Edits still publish with Adena." });
        onChange(false);
      },
    );
    return () => {
      gone = true;
    };
  }, [owner, homePath, recheck, onChange]);

  async function act(run: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      toast("Approve in Adena. You can close its window once it says the transaction was sent.");
      await run();
      toast(done);
    } catch (e) {
      toast(e instanceof WalletError || e instanceof Error ? e.message : "That didn't go through.", "worried");
    } finally {
      setBusy(false);
      setRecheck((n) => n + 1);
    }
  }

  const turnOn = () =>
    act(async () => {
      const expiresAt = Math.floor(Date.now() / 1000) + days * 86_400;
      const messages = await prepareSession(owner, homePath, expiresAt);
      try {
        await send(messages, { memo: "noren quick edits" });
      } catch (e) {
        await abandonSession(owner);
        throw e;
      }
      await confirmSession(owner);
    }, "Quick edits are on");

  const revokeOne = (s: ChainSession) =>
    act(async () => {
      await send([revokeSessionMessage(owner, s.pubKey)], { memo: "noren quick edits off" });
      if (s.here) await forgetLocal(owner);
      await waitForSessions(owner, (list) => !list.includes(s.address));
    }, s.here ? "Quick edits are off" : "That key is switched off");

  const revokeAll = () =>
    act(async () => {
      await send([revokeAllSessionsMessage(owner)], { memo: "noren quick edits off" });
      await forgetLocal(owner);
      await waitForSessions(owner, (list) => list.length === 0);
    }, "Every quick-edit key is switched off");

  if (!view) return <p className="hint">Checking quick edits…</p>;
  if ("error" in view) {
    return (
      <div className="key" style={{ margin: 0 }}>
        <p className="hint" role="alert" style={{ margin: 0 }}>{view.error}</p>
        <button className="btn sm" type="button" style={{ marginTop: 8 }} onClick={() => setRecheck((n) => n + 1)}>Check again</button>
      </div>
    );
  }

  const { status, sessions } = view;
  const others = sessions.filter((s) => !(status.kind === "on" && s.here));
  const scope = (
    <>
      <div className="kr"><span>Can touch</span><b>{webPath(homePath).slice(1)}</b></div>
      <div className="kr"><span>Can spend</span><b>network fees and storage only, ≤ {gnot(SESSION_SPEND_UGNOT)} GNOT a day</b></div>
    </>
  );

  const list = others.length > 0 && (
    <div className="sesslist">
      <b>{status.kind === "on" ? "Other keys on your account" : "Keys on your account"}</b>
      {others.map((s) => (
        <div className="kr" key={s.address}>
          <span>{where(s)} · {inDays(s.expiresAt)}{s.here ? " · this browser" : ""}</span>
          <button className="btn sm" type="button" disabled={busy || !s.pubKey} onClick={() => revokeOne(s)}>Switch off</button>
        </div>
      ))}
      <button className="btn sm" type="button" disabled={busy} onClick={revokeAll} style={{ marginTop: 8 }}>Switch off every key</button>
    </div>
  );

  if (status.kind === "on") {
    const mine = sessions.find((s) => s.here);
    return (
      <div className="key" style={{ margin: 0 }}>
        <b><Icon name="key" /> Quick edits are on · no pop-ups</b>
        {scope}
        <div className="kr"><span>Used today</span><b>{gnot(status.spentUgnot)} of {gnot(SESSION_SPEND_UGNOT)} GNOT</b></div>
        <div className="kr"><span>Expires</span><b>{inDays(status.expiresAt)}</b></div>
        <p className="hint" style={{ marginTop: 10 }}>
          Name, bio, photo, theme and links publish straight away. Changing the price, thanks or the street listing still asks Adena once.
        </p>
        <div className="row2" style={{ marginTop: 8, flexWrap: "wrap" }}>
          <button className="btn sm" type="button" disabled={busy || !mine} onClick={() => mine && revokeOne(mine)}>Turn off</button>
        </div>
        {list}
      </div>
    );
  }

  return (
    <div className="key" style={{ margin: 0 }}>
      <b><Icon name="key" /> Quick edits · publish with no pop-ups</b>
      <p className="hint" style={{ margin: "6px 0 8px" }}>
        {status.kind === "gone"
          ? "Quick edits ended for this browser (they expired or were turned off). Turn them on again with one approval."
          : "Approve once in Adena and this browser gets a key that can only edit your page. It can't send your GNOT anywhere: it only pays the network fee and storage for your edits, and it stops when it expires."}
      </p>
      {scope}
      <div className="kr">
        <span>Expires</span>
        <span className="pills" role="group" aria-label="Quick edits last">
          {SESSION_DAYS.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{d === 1 ? "1 day" : `${d} days`}</button>
          ))}
        </span>
      </div>
      <div className="row2" style={{ marginTop: 10 }}>
        <button className="btn b-shu sm" type="button" disabled={busy} onClick={turnOn}>{busy ? "Waiting for Adena…" : "Turn on quick edits"}</button>
      </div>
      {list}
    </div>
  );
}
