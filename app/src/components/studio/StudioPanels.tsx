"use client";

// Studio's panels, drawn from a page's checked history (F22). Pure: every
// number comes in through props.

import { useState } from "react";

import { sources, supporters, supportersCsv, type Activity } from "@/lib/activity";
import { txUrl } from "@/lib/config";
import { gnot, REACTIONS } from "@/lib/gno";

import { Icon } from "../Sprite";
import { md } from "@/lib/text";
import { toast } from "../Toast";

const DAY = 86_400;
const HUES = ["#cc3c30", "#4a6fa8", "#5f8a4a", "#c9962a", "#7a5bc4", "#e46a7f"];

export function nameFor(addr: string, names: Record<string, string>): string {
  return names[addr] ? `@${names[addr]}` : `${addr.slice(0, 8)}…${addr.slice(-4)}`;
}

function hueOf(addr: string): string {
  let h = 0;
  for (const c of addr) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}

function ago(t: number | null, now: number): string {
  if (t === null) return "";
  const s = Math.max(0, now - t);
  if (s < 90) return "just now";
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 2 * DAY) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / DAY)} days ago`;
}

export function Stats(props: { acts: Activity[]; supporterCount: number; onPage?: number; now: number; goal: { pct: number; left: string; title: string } | null; behind?: boolean }) {
  const { acts, supporterCount, onPage = supporterCount, now, goal, behind = false } = props;
  // While the index is behind, these sums can be short: they say so.
  const soFar = behind ? " so far" : "";
  const month = sources(acts, now - 30 * DAY);
  const all = sources(acts, null);
  const fresh = supporters(acts).filter((s) => s.firstTime !== null && s.firstTime >= now - 30 * DAY).length;
  // goal is already net of refunds (sources), so these are what the page kept.
  const monthTotal = month.tips + month.goal + month.paid;
  const allTotal = all.tips + all.goal + all.paid;
  const parts = [
    month.counts.tips && `${month.counts.tips} tip${month.counts.tips > 1 ? "s" : ""}`,
    month.counts.goal && `${month.counts.goal} pledge${month.counts.goal > 1 ? "s" : ""}`,
    month.counts.paid && `${month.counts.paid} paid link${month.counts.paid > 1 ? "s" : ""}`,
  ].filter(Boolean);
  return (
    <div className="stats">
      <div className="stat">
        <small>Supporters</small><b>{supporterCount}</b>
        <em>{fresh ? `+${fresh} new this month` : "none new this month"}{soFar && " · index catching up"}</em>
        {onPage < supporterCount && <em style={{ display: "block", marginTop: 4 }}>Your page shows {onPage}: it started from an older Noren version, which counted supporters per version.</em>}
      </div>
      <div className="stat" style={{ ["--acc" as string]: "#4a6fa8" }}><small>Last 30 days</small><b>{gnot(monthTotal)} <span className="u">GNOT</span></b><em>{parts.length ? parts.join(" · ") : "nothing yet"}{soFar}</em></div>
      <div className="stat" style={{ ["--acc" as string]: "#5f8a4a" }}><small>All-time</small><b>{gnot(allTotal)} <span className="u">GNOT</span></b><em>0% taken by Noren{all.refunded ? ` · after ${gnot(all.refunded)} GNOT refunded` : ""}</em></div>
      <div className="stat" style={{ ["--acc" as string]: "var(--kin)" }}>
        <small>{goal ? md(goal.title) : "Goal"}</small>
        <b>{goal ? <>{goal.pct}%</> : "—"}</b>
        <em>{goal ? goal.left : "no goal running"}</em>
      </div>
    </div>
  );
}

const RANGES = [
  { key: "30", label: "30d", days: 30 },
  { key: "90", label: "90d", days: 90 },
  { key: "all", label: "All", days: null },
] as const;

export function Sources({ acts, names, now, handle }: { acts: Activity[]; names: Record<string, string>; now: number; handle: string }) {
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("30");
  const days = RANGES.find((r) => r.key === range)?.days ?? null;
  const s = sources(acts, days === null ? null : now - days * DAY);
  const rows = [
    { icon: "matcha", label: "Tips", ugnot: s.tips, color: "#df4a3d" },
    { icon: "target", label: "Goals", ugnot: s.goal, color: "#4a6fa8" },
    { icon: "lock", label: "Paid links", ugnot: s.paid, color: "#c9962a" },
  ];
  const max = Math.max(1, ...rows.map((r) => r.ugnot));
  const list = supporters(acts);

  function csv(): string {
    return supportersCsv(list, names);
  }
  function download() {
    const url = URL.createObjectURL(new Blob([csv()], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `noren-supporters-${handle}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="pn">
      <div className="pnh">
        <h2>Where it came from</h2>
        <span className="rng" role="group" aria-label="Range">
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>{r.label}</button>
          ))}
        </span>
      </div>
      <div className="src">
        {rows.map((r) => (
          <div className="sr" key={r.label}>
            <span><Icon name={r.icon} />{r.label}</span>
            <span className="sb2"><i style={{ width: `${Math.round((r.ugnot / max) * 100)}%`, background: r.color }} /></span>
            <b>{gnot(r.ugnot)} GNOT</b>
          </div>
        ))}
      </div>
      <div className="exp">
        <button className="btn sm" type="button" disabled={!list.length} onClick={() => navigator.clipboard.writeText(csv()).then(() => toast(`${list.length} supporter${list.length > 1 ? "s" : ""} copied as CSV`), () => toast("Couldn't copy. Use Download instead.", "worried"))}>Copy supporters as CSV</button>
        <button className="btn sm" type="button" disabled={!list.length} onClick={download}>Download</button>
        <small>Your data is public on gno.land too. Nobody can take it away.</small>
      </div>
    </div>
  );
}

function describe(a: Activity, names: Record<string, string>, unit: string, goals: Map<number, string>): { title: string; note: string; amount: string } {
  const who = nameFor(a.fan, names);
  // A goal by its title when the history holds the call that set it, else by its number.
  const goal = a.goal === undefined ? "a goal" : goals.has(a.goal) ? `“${goals.get(a.goal)}”` : `goal ${a.goal}`;
  switch (a.kind) {
    case "tip":
      return { title: `${who} sent a ${unit}`, note: (a.message ? `“${a.message}”` : ""), amount: `+${gnot(a.ugnot)}` };
    case "pledge":
      return { title: `${who} pledged to ${goal}`, note: a.message ? `“${a.message}”` : "", amount: `+${gnot(a.ugnot)}` };
    case "unlock":
      return { title: `${who} unlocked a paid link`, note: a.link ?? "", amount: `+${gnot(a.ugnot)}` };
    case "refund":
      return { title: `${who} took back a pledge to ${goal}`, note: "", amount: `−${gnot(a.ugnot)}` };
    case "withdraw":
      return { title: `You collected ${goal}`, note: "Sent to your wallet", amount: `${gnot(a.ugnot)}` };
    case "goal":
      return { title: `You set ${a.message ? `the goal “${a.message}”` : goal}`, note: "", amount: "" };
    case "ema":
      return { title: `${who} hung a wish`, note: (a.message ? `“${a.message}”` : ""), amount: "" };
    case "react": {
      const r = REACTIONS.find((x) => x.key === a.reaction);
      return { title: `${who} reacted ${r?.emoji ?? ""}`.trim(), note: "", amount: "" };
    }
  }
}

export function ActivityList({ acts, names, now, unit }: { acts: Activity[]; names: Record<string, string>; now: number; unit: string }) {
  // Goal titles from the calls that set them, so activity names goals, not numbers.
  const goals = new Map(acts.filter((a) => a.kind === "goal" && a.goal !== undefined && a.message).map((a) => [a.goal as number, a.message]));
  const [shown, setShown] = useState(12);
  const recent = [...acts].reverse();
  return (
    <div className="pn">
      <h2>Recent activity <span className="chip on">from the chain</span></h2>
      {recent.length === 0 && <p className="hint" style={{ padding: "12px 18px" }}>Nothing yet. Share your page and the first tip lands here.</p>}
      {recent.slice(0, shown).map((a, i) => {
        const d = describe(a, names, unit, goals);
        return (
          <a className="act" key={`${a.hash}-${i}`} href={txUrl(a.hash)} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
            <span className="hanko" style={{ background: hueOf(a.fan) }}>{(names[a.fan] || a.fan.slice(2))[0]?.toUpperCase()}</span>
            <span>
              <b>{d.title}</b>
              <small>{[d.note, ago(a.time, now)].filter(Boolean).join(" · ")}</small>
            </span>
            {d.amount ? <span className="amt">{d.amount}</span> : <Icon name={a.kind === "ema" ? "ema" : "sparkle"} />}
          </a>
        );
      })}
      {recent.length > shown && (
        <div style={{ padding: "10px 18px" }}><button className="btn sm" type="button" onClick={() => setShown((n) => n + 24)}>Show more</button></div>
      )}
    </div>
  );
}
