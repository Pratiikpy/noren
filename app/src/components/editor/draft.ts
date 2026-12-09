// The editor's draft of a page, its validation, and the chain values it maps
// to. Validation mirrors the realms (gno/p/noren/v0, gno/r/hub/v1), so the
// editor stops what the chain would refuse before anyone signs.

import {
  checkAvatar, checkLine, checkNymDigits, checkNymStem, checkUrl, encodeLinks, HUB, LIMITS, parseGnot,
  type Link, type ThemeKey, type UnitKey,
} from "@/lib/gno";
import type { HomeContent } from "@/lib/home-source";
import type { PageSettings } from "@/lib/tx";

export type Draft = {
  name: string;
  bio: string;
  avatar: string;
  theme: ThemeKey;
  links: Link[];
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
  unit: "matcha",
  price: "1",
  thanks: "ありがとう! Your matcha keeps my pencils moving.",
  listed: true,
  nymStem: "",
  nymDigits: "001",
  useAddress: false,
};

export type DraftErrors = Partial<Record<"name" | "bio" | "avatar" | "price" | "thanks" | "nym" | "links", string>>;

export function validate(d: Draft, nameLocked: boolean): DraftErrors {
  const e: DraftErrors = {};
  const name = checkLine(d.name, LIMITS.name);
  if (name) e.name = name;
  if (d.bio && checkLine(d.bio, LIMITS.bio)) e.bio = checkLine(d.bio, LIMITS.bio) ?? undefined;
  const av = checkAvatar(d.avatar);
  if (av) e.avatar = av;
  const ugnot = parseGnot(d.price);
  if (ugnot === null || ugnot < HUB.minUgnot) e.price = "Use a price of at least 0.01 GNOT, like 1 or 0.5.";
  if (d.thanks && checkLine(d.thanks, LIMITS.thanks)) e.thanks = checkLine(d.thanks, LIMITS.thanks) ?? undefined;
  if (!nameLocked && !d.useAddress) {
    const n = checkNymStem(d.nymStem) ?? checkNymDigits(d.nymDigits);
    if (n) e.nym = n;
  }
  if (d.links.length > LIMITS.links) e.links = `A page holds at most ${LIMITS.links} links.`;
  for (const l of d.links) {
    const bad = checkLine(l.label, LIMITS.label) ?? checkUrl(l.url);
    if (bad) {
      e.links = `"${l.label || l.url}": ${bad}`;
      break;
    }
  }
  return e;
}

export function nymName(d: Draft): string {
  return `nym-${d.nymStem}${d.nymDigits}`;
}

export function toContent(d: Draft): HomeContent {
  return { name: d.name.trim(), bio: d.bio.trim(), avatar: d.avatar.trim(), theme: d.theme, links: encodeLinks(d.links) };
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
    const m = /^(.*?)\s*[-–|]\s*(https?:\/\/\S+)$/.exec(line) ?? /^()(https?:\/\/\S+)$/.exec(line);
    if (!m || checkUrl(m[2])) {
      skipped++;
      continue;
    }
    const label = (m[1] || m[2].replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0]).slice(0, LIMITS.label);
    links.push({ label, url: m[2] });
  }
  return { links, skipped };
}
