// The editor's draft of a page, its validation, and the chain values it maps
// to. Validation mirrors the realms (gno/p/noren/v2, gno/r/hub/v4), so the
// editor stops what the chain would refuse before anyone signs.

import {
  checkAvatar, checkLine, checkNymDigits, checkNymStem, checkUrl, encodeLinks, HUB, LIMITS, parseGnot, withScheme,
  type Link, type ThemeKey, type UnitKey,
} from "@/lib/gno";
import type { HomeContent } from "@/lib/home-source";
import { encodeHidden, type BlockKey } from "@/lib/blocks";
import { checkSocials, encodeSocials, type LayoutKey, type Social } from "@/lib/social";
import type { PageSettings } from "@/lib/tx";

export type Draft = {
  name: string;
  bio: string;
  avatar: string;
  theme: ThemeKey;
  links: Link[];
  social: Social[];
  layout: LayoutKey;
  /** Hub blocks the page hides (ADR-34). */
  hidden: BlockKey[];
  unit: UnitKey;
  price: string; // GNOT, as typed
  thanks: string;
  listed: boolean;
  nymStem: string;
  nymDigits: string;
  useAddress: boolean;
};

export const EXAMPLE_DRAFT: Draft = {
  name: "Hana Mori",
  bio: "Illustrator of tiny gnomes. Sticker packs, speedpaints and a zine now and then.",
  avatar: "",
  theme: "sakura",
  links: [
    { label: "Sticker shop · gnome pack vol.2", url: "https://example.com/shop" },
    { label: "Speedpaints on YouTube", url: "https://youtube.com" },
  ],
  social: [],
  layout: "stack",
  hidden: [],
  unit: "matcha",
  price: "1",
  thanks: "ありがとう! Your matcha keeps my pencils moving.",
  listed: true,
  nymStem: "",
  nymDigits: "001",
  useAddress: false,
};

export type DraftErrors = Partial<Record<"name" | "bio" | "avatar" | "price" | "thanks" | "nym" | "links" | "social", string>>;

export function validate(d: Draft, nameLocked: boolean): DraftErrors {
  const e: DraftErrors = {};
  // Each message names its field, because it can reach a toast far from the field.
  const name = checkLine(d.name, LIMITS.name);
  if (name) e.name = `Display name: ${name}`;
  // The bio and thank-you note are optional and published trimmed, so they are checked trimmed.
  const bio = d.bio.trim();
  if (bio && checkLine(bio, LIMITS.bio)) e.bio = `Bio: ${checkLine(bio, LIMITS.bio)}`;
  const av = checkAvatar(d.avatar);
  if (av) e.avatar = `Photo: ${av}`;
  const ugnot = parseGnot(d.price);
  if (ugnot === null || ugnot < HUB.minUgnot) e.price = "Price of one: use at least 0.01 GNOT, like 1 or 0.5.";
  const thanks = d.thanks.trim();
  if (thanks && checkLine(thanks, LIMITS.thanks)) e.thanks = `Thank-you note: ${checkLine(thanks, LIMITS.thanks)}`;
  if (!nameLocked && !d.useAddress) {
    const n = checkNymStem(d.nymStem) ?? checkNymDigits(d.nymDigits);
    if (n) e.nym = `gno.land name: ${n}`;
  }
  if (d.links.length > LIMITS.links) e.links = `A page holds at most ${LIMITS.links} links.`;
  for (const l of d.links) {
    const bad = checkLine(l.label, LIMITS.label) ?? checkUrl(l.url) ?? (l.group ? checkLine(l.group, LIMITS.group) : null);
    if (bad) {
      e.links = `"${l.label || l.url}": ${bad}`;
      break;
    }
  }
  const social = checkSocials(d.social ?? []);
  if (social) e.social = social;
  return e;
}

export function nymName(d: Draft): string {
  return `nym-${d.nymStem}${d.nymDigits}`;
}

export function toContent(d: Draft): HomeContent {
  return {
    name: d.name.trim(), bio: d.bio.trim(), avatar: d.avatar.trim(), theme: d.theme, links: encodeLinks(d.links),
    social: encodeSocials(d.social ?? []),
    // The default layout is stored as "", as the realm reads it.
    layout: !d.layout || d.layout === "stack" ? "" : d.layout,
    hidden: encodeHidden(d.hidden ?? []),
  };
}

export function toSettings(d: Draft): PageSettings {
  return { unit: d.unit, priceUgnot: parseGnot(d.price) ?? 0, thanks: d.thanks.trim(), listed: d.listed };
}

/** Parses pasted links: "Label - https://..." or a bare URL, one per line. */
export function parseBulk(text: string): { links: Link[]; skipped: number } {
  const links: Link[] = [];
  let skipped = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // "Label - link", "Label: link", "Label link" or a bare link; a link may come without https://.
    const m = /^(.*?)\s*(?:[-–—|:]\s+|\s)(\S+\.\S+)$/.exec(line) ?? /^()(\S+\.\S+)$/.exec(line);
    const url = m ? withScheme(m[2]) : "";
    if (!m || checkUrl(url)) {
      skipped++;
      continue;
    }
    const host = url.replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0];
    const label = (m[1].replace(/[-–—|:]\s*$/, "").trim() || SITE_NAMES[host.toLowerCase()] || host).slice(0, LIMITS.label);
    links.push({ label, url });
  }
  return { links, skipped };
}

/** Names for links pasted without a label. */
const SITE_NAMES: Record<string, string> = {
  "youtube.com": "YouTube", "youtu.be": "YouTube", "instagram.com": "Instagram", "x.com": "X", "twitter.com": "X", "tiktok.com": "TikTok",
  "github.com": "GitHub", "twitch.tv": "Twitch", "discord.gg": "Discord", "t.me": "Telegram", "bsky.app": "Bluesky", "ko-fi.com": "Ko-fi",
};

/** One thing a complete page has (PRD F7). */
export type CheckItem = { key: "name" | "photo" | "bio" | "links" | "tips" | "fund"; label: string; done: boolean; anchor: string };

/**
 * The setup checklist: what a complete Noren page has, judged from the draft
 * and from what is on chain, never from which sections were opened. A page
 * is complete when all six are done.
 */
export function checklist(d: Draft, ctx: { nameReady: boolean; onHub: boolean; hasGoalOrWishes: boolean; beforeOpening?: boolean }): CheckItem[] {
  return [
    { key: "name", label: "A name for your page", done: ctx.nameReady, anchor: "mk-name" },
    { key: "photo", label: "A photo", done: d.avatar.trim() !== "", anchor: "mk-look" },
    { key: "bio", label: "A line about you", done: d.bio.trim() !== "", anchor: "mk-about" },
    { key: "links", label: "At least one link", done: d.links.some((l) => !l.archived), anchor: "mk-links" },
    // Before the page is open, a valid price is all tips need; a goal or a
    // wishlist can only be set once it is open, so it is not asked for yet.
    { key: "tips", label: "Open for tips", done: ctx.onHub || (ctx.beforeOpening === true && (parseGnot(d.price) ?? 0) >= HUB.minUgnot), anchor: "mk-tips" },
    ...(ctx.beforeOpening ? [] : [{ key: "fund" as const, label: "A goal or a wishlist", done: ctx.hasGoalOrWishes, anchor: "mk-goal" }]),
  ];
}
