"use client";

// Alerts in Studio (F17): which events ping the owner, and where (their own
// Discord channel through a webhook, or a chat with the Noren Telegram bot).
// Reading needs nothing; every change is one signed Noren challenge in Adena.

import { useEffect, useState } from "react";

import { WalletError } from "@/lib/adena";
import { bindingFor, savePayload, sha256Hex } from "@/lib/alerts-binding";
import { DISCORD_WEBHOOK } from "@/lib/discord";
import { post, prove } from "@/lib/noren-api";

import { toast } from "../Toast";

type Kind = "tip" | "pledge" | "unlock" | "ema" | "reminder";
type Status = { kinds: Kind[]; discord: boolean; telegram: boolean; telegramReady: boolean; problem: string | null; ready: boolean };

const KINDS: { key: Kind; label: string; note: string }[] = [
  { key: "tip", label: "Tips", note: "When someone sends you a tip" },
  { key: "pledge", label: "Goal pledges", note: "Each pledge, and when the goal is reached" },
  { key: "unlock", label: "Paid links", note: "When someone unlocks one" },
  { key: "ema", label: "Wishes", note: "A new ema on your wall" },
  { key: "reminder", label: "Goal reminders", note: "48 h and 8 h before the deadline" },
];

const TG_WATCH_MS = 4_000;
const TG_WATCH_FOR_MS = 10 * 60_000;

export function AlertsPanel({ owner }: { owner: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [kinds, setKinds] = useState<Kind[] | null>(null);
  const [webhook, setWebhook] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [watchTg, setWatchTg] = useState(0);
  const [recheck, setRecheck] = useState(0);
  /** The last problem with a change, kept on screen until the next try. */
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let gone = false;
    post<Status>("/api/alerts", { action: "status", page: owner }).then(
      (s) => !gone && (setStatus(s), setError("")),
      (e: unknown) => !gone && setError(e instanceof Error ? e.message : "Couldn't read your alerts."),
    );
    return () => {
      gone = true;
    };
  }, [owner, recheck]);

  // After Connect Telegram, watch for the bot to link the chat.
  useEffect(() => {
    if (!watchTg) return;
    const t = setInterval(() => {
      if (Date.now() - watchTg > TG_WATCH_FOR_MS) return setWatchTg(0);
      post<Status>("/api/alerts", { action: "status", page: owner }).then((s) => {
        if (s.telegram) {
          setStatus(s);
          setWatchTg(0);
          toast("Telegram is connected");
        }
      }, () => undefined);
    }, TG_WATCH_MS);
    return () => clearInterval(t);
  }, [watchTg, owner]);

  async function act<T>(key: string, binding: string, run: (proof: unknown) => Promise<T>, done?: string): Promise<T | null> {
    setBusy(key);
    setNotice("");
    try {
      toast("Sign in Adena: a signature, not a payment");
      const proof = await prove("alerts", owner, owner, binding);
      const out = await run(proof);
      if (done) toast(done);
      return out;
    } catch (e) {
      const message = e instanceof WalletError || e instanceof Error ? e.message : "That didn't go through.";
      toast(message, "worried");
      setNotice(message);
      return null;
    } finally {
      setBusy(null);
    }
  }

  if (error) {
    return (
      <div style={{ padding: "4px 18px 18px" }}>
        <p className="hint" role="alert">{error}</p>
        <button className="btn sm" type="button" onClick={() => setRecheck((n) => n + 1)}>Try again</button>
      </div>
    );
  }
  if (!status) return <p className="hint" style={{ padding: "4px 18px 18px" }}>Checking your alerts…</p>;
  if (!status.ready) return <p className="hint" style={{ padding: "4px 18px 18px" }}>Alerts aren&apos;t set up on this Noren server yet.</p>;

  const chosen = kinds ?? status.kinds;
  const changed = kinds !== null && [...kinds].sort().join() !== [...status.kinds].sort().join();
  const anyChannel = status.discord || status.telegram;
  const save = async (discord?: string) =>
    act("save", bindingFor("save", await sha256Hex(savePayload(chosen, discord))), (proof) => post<Status>("/api/alerts", { action: "save", proof, kinds: chosen, ...(discord !== undefined ? { discord } : {}) }), discord === "" ? "Discord is disconnected" : discord ? "Discord is connected: check your channel for a test message" : "Alerts saved").then((s) => {
      if (!s) return;
      setStatus(s);
      setKinds(null);
      setWebhook("");
    });

  return (
    <>
      {status.problem && <p className="warnbox" role="status" style={{ margin: "0 18px 10px" }}>{status.problem}</p>}
      {notice && <p className="warnbox" role="alert" style={{ margin: "0 18px 10px" }}>{notice}</p>}
      {KINDS.map((k) => {
        const on = chosen.includes(k.key);
        return (
          <div className="tg" key={k.key}>
            <span>{k.label}<small>{k.note}</small></span>
            <button className="sw2" type="button" role="switch" aria-checked={on} aria-label={k.label} onClick={() => setKinds(on ? chosen.filter((x) => x !== k.key) : [...chosen, k.key])} />
          </div>
        );
      })}
      {changed && (
        <div style={{ padding: "10px 18px" }}>
          <button className="btn b-shu sm" type="button" disabled={!!busy} onClick={() => save()}>{busy === "save" ? "Sign in Adena…" : "Save alerts"}</button>
          {!anyChannel && <small className="hint" style={{ marginLeft: 10 }}>Connect Discord or Telegram below to receive them.</small>}
        </div>
      )}

      <div className="tg">
        <span>Discord<small>{status.discord ? "Pings go to your channel's webhook" : "Your own channel: Settings → Integrations → Webhooks"}</small></span>
        {status.discord && <button className="btn sm" type="button" disabled={!!busy} onClick={() => save("")}>Disconnect</button>}
      </div>
      {!status.discord && (
        <form
          className="sign"
          style={{ margin: "0 18px 12px" }}
          onSubmit={(e) => {
            e.preventDefault();
            const url = webhook.trim();
            if (!DISCORD_WEBHOOK.test(url)) {
              setNotice("That isn't a Discord webhook link. In Discord: channel settings → Integrations → Webhooks → Copy Webhook URL.");
              return;
            }
            void save(url);
          }}
        >
          <input value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" aria-label="Discord webhook URL" autoComplete="off" spellCheck={false} />
          <button type="submit" disabled={!!busy || !webhook.trim()}>Connect</button>
        </form>
      )}

      <div className="tg">
        <span>
          Telegram
          <small>
            {!status.telegramReady
              ? "Not set up on this Noren server yet"
              : status.telegram
                ? "Pings come from the Noren bot"
                : watchTg
                  ? "Press Start in Telegram, then come back"
                  : "A chat with the Noren bot"}
          </small>
        </span>
        {status.telegramReady &&
          (status.telegram ? (
            <button className="btn sm" type="button" disabled={!!busy} onClick={() => act("tg-off", bindingFor("telegram-off"), (proof) => post<Status>("/api/alerts", { action: "telegram-off", proof }), "Telegram is disconnected").then((s) => s && setStatus(s))}>Disconnect</button>
          ) : (
            <button
              className="btn sm"
              type="button"
              disabled={!!busy}
              onClick={() =>
                act("tg", bindingFor("telegram"), (proof) => post<{ url: string }>("/api/alerts", { action: "telegram", proof })).then((r) => {
                  if (!r) return;
                  window.open(r.url, "_blank", "noopener,noreferrer");
                  setWatchTg(Date.now());
                })
              }
            >
              Connect
            </button>
          ))}
      </div>
    </>
  );
}
