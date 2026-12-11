// What an alert says (F17). Pure functions: one hub event in, one short
// message out. Each channel's copy is built from parts, with the fan's words
// made safe for that channel as they are added: escaped for Discord (where
// mentions are also switched off when sent), with links broken for Telegram.
// Nothing is patched afterwards, so text a fan writes can't undo it.

import type { Activity } from "@/lib/activity";
import { gnot, REACTIONS, UNITS } from "@/lib/gno";

const WORDS = 200;
const ZW = "​";

function clip(s: string, n = WORDS): string {
  const chars = [...s.replace(/\s+/g, " ").trim()];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : chars.join("");
}

/** Escapes Discord markdown in text someone else wrote, and breaks its links and mentions. */
export function escapeDiscord(s: string): string {
  return s
    .replace(/([\\*_~`|>[\]()#\-<])/g, "\\$1")
    .replace(/@/g, `@${ZW}`)
    .replace(/:\/\//g, `:${ZW}//`);
}

/** Plain text (Telegram) still turns URLs into links, so a fan's URL is broken up there too. */
export function defuseLinks(s: string): string {
  return s.replace(/:\/\//g, `:${ZW}//`).replace(/\bwww\./gi, (m) => `${m.slice(0, 3)}${ZW}.`);
}

export type AlertContext = {
  /** gno.land name or short address of the fan. */
  who: string;
  /** The page's link, gno.land/u/<name>. */
  pageUrl: string;
  unit: string;
  /** For pledges: the goal's title and progress after this pledge. */
  goal?: { title: string; raisedUgnot: number; targetUgnot: number; reached: boolean } | null;
};

export type AlertText = { plain: string; discord: string };

/** Our own lines as they are; { fan } parts are a fan's words, made safe per channel. */
type Part = string | false | undefined | { fan: string };

function both(parts: Part[]): AlertText {
  const plain: string[] = [];
  const discord: string[] = [];
  for (const p of parts) {
    if (!p) continue;
    if (typeof p === "string") {
      plain.push(p);
      discord.push(p);
    } else if (p.fan) {
      plain.push(`“${defuseLinks(p.fan)}”`);
      discord.push(`“${escapeDiscord(p.fan)}”`);
    }
  }
  return { plain: plain.join("\n"), discord: discord.join("\n") };
}

export function alertFor(a: Activity, c: AlertContext): AlertText | null {
  const unit = UNITS.find((u) => u.key === c.unit);
  const words = { fan: a.message ? clip(a.message) : "" };
  switch (a.kind) {
    case "tip":
      return both([`${unit?.emoji ?? "💌"} ${c.who} sent you ${gnot(a.ugnot)} GNOT on Noren`, words, c.pageUrl]);
    case "pledge": {
      const g = c.goal;
      const progress = g ? `${Math.min(100, Math.round((g.raisedUgnot / Math.max(1, g.targetUgnot)) * 100))}% of ${gnot(g.targetUgnot)} GNOT` : "";
      return both([
        `🎯 ${c.who} pledged ${gnot(a.ugnot)} GNOT${g ? ` to “${clip(g.title, 60)}”` : ""}`,
        words,
        g?.reached ? `🎉 Your goal is reached (${progress}). Collect it from the editor.` : progress && `Now at ${progress}.`,
        c.pageUrl,
      ]);
    }
    case "unlock":
      return both([`🔓 ${c.who} unlocked a paid link for ${gnot(a.ugnot)} GNOT`, c.pageUrl]);
    case "ema":
      return both([`🪧 ${c.who} hung a wish on your wall`, words, c.pageUrl]);
    case "react": {
      const r = REACTIONS.find((x) => x.key === a.reaction);
      return r ? both([`${r.emoji} ${c.who} reacted to your page`, c.pageUrl]) : null;
    }
    default:
      return null;
  }
}

/** The goal reminder, at 48 and 8 hours before the deadline. */
export function reminderFor(title: string, hoursLeft: number, raisedUgnot: number, targetUgnot: number, pageUrl: string): AlertText {
  const pct = Math.min(100, Math.round((raisedUgnot / Math.max(1, targetUgnot)) * 100));
  const line = `⏳ About ${hoursLeft} hour${hoursLeft === 1 ? "" : "s"} left on “${clip(title, 60)}”: ${pct}% of ${gnot(targetUgnot)} GNOT so far.`;
  return both([line, pct < 100 ? "A nudge to your fans now could get it over the line." : "It is already reached.", pageUrl]);
}

/** Which alert kind setting an event falls under. */
export function settingFor(kind: Activity["kind"]): "tip" | "pledge" | "unlock" | "ema" | null {
  if (kind === "tip" || kind === "pledge" || kind === "unlock" || kind === "ema") return kind;
  return null;
}
