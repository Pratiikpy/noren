// Social links and layouts, mirroring gno.land/p/nym-noren001/noren/v1
// (social.gno, layout.gno), so the editor refuses what the realm would refuse
// and draws what gnoweb draws.

import { SOCIAL_ICON_PATHS } from "@/generated/social-icons";

import { checkUrl, LIMITS } from "./gno";

/** The globe Noren draws for a personal website (social.gno websitePath). */
const WEBSITE_PATH =
  "M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21Zm7.4 6h-3.1a16 16 0 0 0-1.4-3.7 8.6 8.6 0 0 1 4.5 3.7ZM12 3.5c.9 1.1 1.7 2.5 2.2 4H9.8c.5-1.5 1.3-2.9 2.2-4ZM3.7 14a8.7 8.7 0 0 1 0-4h3.4a16.4 16.4 0 0 0 0 4H3.7Zm.9 2.5h3.1c.3 1.3.8 2.6 1.4 3.7a8.6 8.6 0 0 1-4.5-3.7Zm3.1-9H4.6a8.6 8.6 0 0 1 4.5-3.7c-.6 1.1-1.1 2.4-1.4 3.7ZM12 20.5c-.9-1.1-1.7-2.5-2.2-4h4.4c-.5 1.5-1.3 2.9-2.2 4Zm2.6-6.5H9.4a14.4 14.4 0 0 1 0-4h5.2a14.4 14.4 0 0 1 0 4Zm.3 6.2c.6-1.1 1.1-2.4 1.4-3.7h3.1a8.6 8.6 0 0 1-4.5 3.7Zm2-6.2a16.4 16.4 0 0 0 0-4h3.4a8.7 8.7 0 0 1 0 4h-3.4Z";

export type SocialKind = { key: string; name: string; color: string; hosts: readonly string[]; path: string };

export const SOCIAL_KINDS: readonly SocialKind[] = [
  ...SOCIAL_ICON_PATHS,
  { key: "website", name: "Website", color: "#2a2440", hosts: [], path: WEBSITE_PATH },
];

export type Social = { kind: string; url: string };

export function socialKind(key: string): SocialKind | undefined {
  return SOCIAL_KINDS.find((k) => k.key === key);
}

function hostOf(url: string): string {
  const rest = url.slice(url.indexOf("://") + 3);
  let host = rest.split(/[/?#]/)[0];
  const colon = host.lastIndexOf(":");
  if (colon >= 0) host = host.slice(0, colon);
  return host.toLowerCase();
}

/** Why the realm would refuse this social link, or null. */
export function checkSocial(s: Social): string | null {
  const k = socialKind(s.kind);
  if (!k) return "Pick which site this is.";
  const bad = checkUrl(s.url);
  if (bad) return bad;
  if (k.key === "mastodon") {
    // Mastodon runs on many servers: its logo needs a profile address, https://<server>/@name.
    const rest = s.url.slice(s.url.indexOf("://") + 3);
    const at = rest.indexOf("/@");
    return at >= 0 && at + 2 < rest.length && !/[/?#]/.test(rest.slice(at + 2)) ? null : "A Mastodon link is your profile's address, like https://mastodon.social/@you.";
  }
  if (k.hosts.length === 0) return null;
  const host = hostOf(s.url);
  if (k.hosts.some((h) => host === h || host.endsWith("." + h))) {
    return carriesUrl(s.url) ? `Use your ${k.name} profile's own address, not a link that sends people somewhere else.` : null;
  }
  return `A ${k.name} link has to be on ${k.hosts.join(" or ")}.`;
}

/** Mirrors noren/v3 carriesURL: a link that hands its visitor on to another address. */
export function carriesUrl(u: string): boolean {
  const rest = u.slice(u.indexOf("://") + 3).toLowerCase();
  const i = rest.search(/[/?#]/);
  if (i < 0) return false;
  const tail = rest.slice(i);
  return ["http:", "https:", "http%3a", "https%3a", "%2f%2f", "//", "redirect", "/away", "/l.php", "url="].some((m) => tail.includes(m));
}

/** Why the realm would refuse this list, or null. */
export function checkSocials(list: Social[]): string | null {
  if (list.length > LIMITS.socials) return `A page shows at most ${LIMITS.socials} social links.`;
  for (let i = 0; i < list.length; i++) {
    const bad = checkSocial(list[i]);
    if (bad) return `${socialKind(list[i].kind)?.name ?? "Social link"}: ${bad}`;
    if (list.slice(0, i).some((t) => t.kind === list[i].kind && t.url === list[i].url)) return "The same social link is listed twice.";
  }
  return null;
}

export function encodeSocials(list: Social[]): string {
  return list.map((s) => `${s.kind}\t${s.url}`).join("\n");
}

export function decodeSocials(s: string): Social[] {
  if (!s) return [];
  return s.split("\n").map((line) => {
    const i = line.indexOf("\t");
    return i < 0 ? { kind: line, url: "" } : { kind: line.slice(0, i), url: line.slice(i + 1) };
  });
}

/** Guesses the kind from a pasted profile address, for the editor. */
export function guessKind(url: string): string {
  if (checkUrl(url)) return "website";
  const host = hostOf(url);
  const k = SOCIAL_KINDS.find((x) => x.hosts.some((h) => host === h || host.endsWith("." + h)));
  return k?.key ?? (/\/@[^/]+$/.test(url) ? "mastodon" : "website");
}

export const LAYOUTS = [
  { key: "stack", name: "Stack", note: "One button per line, under a centred header." },
  { key: "cards", name: "Cards", note: "Each link a card, two to a row." },
  { key: "grid", name: "Grid", note: "Three buttons to a row, for many short links." },
  { key: "split", name: "Split", note: "You on the left, your links on the right." },
  { key: "minimal", name: "Minimal", note: "No curtain: a small header and a plain list." },
] as const;

export type LayoutKey = (typeof LAYOUTS)[number]["key"];

export function layoutOf(key: string): LayoutKey {
  return LAYOUTS.some((l) => l.key === key) ? (key as LayoutKey) : "stack";
}
