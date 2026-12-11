// Pure helpers shared by the server and the browser: amounts, names, the
// limits the realms enforce, and the page model. Every rule here mirrors the
// Gno source it names, so the editor rejects what the chain would reject.

export const UGNOT_PER_GNOT = 1_000_000;

/** Limits from gno.land/p/nym-noren001/noren/v1 (noren.gno). */
export const LIMITS = {
  name: 40,
  bio: 160,
  label: 48,
  url: 512,
  links: 24,
  thanks: 120,
  message: 120,
  goal: 60,
  wishName: 40,
  wishes: 10,
  paidLinks: 10,
  avatar: 4096,
  group: 32,
  socials: 8,
} as const;

/** Hub limits from gno.land/r/nym-noren001/hub/v4 (hub.gno). */
export const HUB = {
  minUgnot: 10_000,
  minGoalBlocks: 100,
  maxGoalBlocks: 3_600_000,
} as const;

export const THEMES = [
  { key: "sakura", name: "Sakura", kanji: "桜", light: "#ffe1e8", wave: "#ffd0db", accent: "#e46a7f", curtain: "#25305f" },
  { key: "sora", name: "Sora", kanji: "空", light: "#dfedf8", wave: "#cde2f3", accent: "#4a6fa8", curtain: "#2b4f86" },
  { key: "matcha", name: "Matcha", kanji: "抹茶", light: "#e5efd9", wave: "#d6e6c4", accent: "#5f8a4a", curtain: "#35552a" },
  { key: "yuzu", name: "Yuzu", kanji: "柚子", light: "#fff2c8", wave: "#ffe7a1", accent: "#c9962a", curtain: "#7a5410" },
  { key: "fuji", name: "Fuji", kanji: "藤", light: "#ece4ff", wave: "#ddd0fb", accent: "#7a5bc4", curtain: "#4b2f8a" },
] as const;
export type ThemeKey = (typeof THEMES)[number]["key"];

export const UNITS = [
  { key: "matcha", name: "matcha", emoji: "🍵" },
  { key: "onigiri", name: "onigiri", emoji: "🍙" },
  { key: "dango", name: "dango", emoji: "🍡" },
  { key: "ramen", name: "ramen", emoji: "🍜" },
  { key: "coffee", name: "coffee", emoji: "☕" },
] as const;
export type UnitKey = (typeof UNITS)[number]["key"];

export const REACTIONS = [
  { key: "sakura", emoji: "🌸" },
  { key: "sparkle", emoji: "✨" },
  { key: "matcha", emoji: "🍵" },
  { key: "party", emoji: "🎉" },
] as const;

export function theme(key: string) {
  return THEMES.find((t) => t.key === key) ?? THEMES[0];
}

export function unit(key: string) {
  return UNITS.find((u) => u.key === key) ?? UNITS[0];
}

/** Formats ugnot as GNOT with up to six decimals: 2500000 -> "2.5". */
export function gnot(ugnot: number | bigint): string {
  const n = BigInt(ugnot);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / 1_000_000n;
  const frac = abs % 1_000_000n;
  const fracStr = frac === 0n ? "" : "." + frac.toString().padStart(6, "0").replace(/0+$/, "");
  return (neg ? "-" : "") + whole.toString() + fracStr;
}

/**
 * Parses a GNOT amount typed by a person ("2", "0.5", or "0,5" from a comma
 * keyboard) into ugnot, or null. At most 1,000,000,000 GNOT, the hub's own
 * limit, so every amount stays an exact JavaScript number.
 */
export function parseGnot(text: string): number | null {
  // A comma typed as the decimal mark counts as the point; nothing else is changed.
  const raw = text.trim();
  const t = raw.includes(".") ? raw : raw.replace(",", ".");
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * UGNOT_PER_GNOT + Number(frac.padEnd(6, "0"));
}

// Control characters, plus the Unicode line and paragraph separators.
const CONTROL = new RegExp(
  "[" + String.fromCharCode(0) + "-" + String.fromCharCode(0x1f) + String.fromCharCode(0x7f) + "-" +
    String.fromCharCode(0x9f) + String.fromCharCode(0x2028) + String.fromCharCode(0x2029) + "]",
);

/**
 * What an amount field keeps of what was typed: digits and one decimal mark,
 * where a comma (as on many phone keypads) counts as the decimal point.
 */
export function decimalInput(typed: string): string {
  const t = typed.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const dot = t.indexOf(".");
  return dot < 0 ? t : t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, "");
}

/** Half of an emoji or other pair, which Gno source cannot hold (a pasted fragment). */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/**
 * Characters that make text say something other than it shows (noren/v3
 * hiddenOrFlipping): direction overrides and isolates, and the invisible
 * zero-width space, word joiner and byte-order mark.
 */
const HIDDEN_OR_FLIPPING = /[\u202A-\u202E\u2066-\u2069\u200B\u2060\uFEFF]/;
/** A first character that shows nothing on its own: a joiner, a mark or a variation selector. */
const INVISIBLE_START = /^[\u200C\u200D\uFE00-\uFE0F\p{M}]/u;

/** Mirrors noren.CheckLine (noren/v3): not blank, at most max characters, one line, nothing hidden or flipped. */
export function checkLine(s: string, max: number): string | null {
  if (s.trim() === "") return "Please fill this in.";
  if ([...s].length > max) return `Keep it to ${max} characters.`;
  if (CONTROL.test(s)) return "Use a single line, without line breaks.";
  if (LONE_SURROGATE.test(s)) return "Part of an emoji or symbol got cut off. Delete it and type it again.";
  if (HIDDEN_OR_FLIPPING.test(s) || INVISIBLE_START.test(s)) return "Remove the invisible or direction-changing characters (often pasted in by accident).";
  return null;
}

/** A link typed without https:// (shop.example.com) gets it added; anything else is kept as typed. */
export function withScheme(u: string): string {
  const t = u.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(t) || !/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(t) ? t : `https://${t}`;
}

/** Mirrors noren/v3 publicHost: an ASCII name with a dot, not an IP address or localhost, an optional port. */
export function publicHost(hostPort: string): boolean {
  let host = hostPort;
  const colon = host.lastIndexOf(":");
  if (colon >= 0) {
    const port = host.slice(colon + 1);
    if (!/^\d{1,5}$/.test(port) || Number(port) === 0 || Number(port) > 65535) return false;
    host = host.slice(0, colon);
  }
  host = host.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost")) return false;
  if (!/^[a-z0-9.-]+$/.test(host)) return false;
  return !/^[0-9.]+$/.test(host);
}

/** Mirrors noren.CheckURL (noren/v3). */
export function checkUrl(u: string): string | null {
  const bad = "Use a full link that starts with https:// or http://.";
  if (!u || [...u].length > LIMITS.url || CONTROL.test(u) || /[ <>"'`\\]/.test(u)) return bad;
  const m = /^https?:\/\/([^/?#]*)/.exec(u);
  if (!m) return bad;
  const host = m[1];
  if (host === "" || host.startsWith(".") || host.includes("@")) return bad;
  if (/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/.test(u)) return "This link has invisible characters in it. Type it again.";
  if (!publicHost(host)) {
    return /[^\x00-\x7F]/.test(host)
      ? "Write the site's name in plain letters (its xn-- form), so it can't pass for a look-alike."
      : "Use a public website address, not a computer's own name or an IP address.";
  }
  return null;
}

/** Mirrors noren/v3 plainSVG: an SVG photo that pulls in and runs nothing. */
export function plainSvg(b64: string): boolean {
  let raw: string;
  try {
    raw = atob(b64);
  } catch {
    return false;
  }
  const s = raw.toLowerCase();
  if (!raw || !s.includes("<svg")) return false;
  if (["<script", "javascript:", "<foreignobject", "<iframe", "<image", "<use", 'href="http', "href='http", "url(http", "@import"].some((x) => s.includes(x))) return false;
  return !/[ \t\n]on[a-z]+=/.test(s);
}

/** Mirrors noren.CheckAvatar. */
export function checkAvatar(a: string): string | null {
  if (a === "") return null;
  const bad = "Paste a direct image link: https://i.imgur.com/…, a GitHub avatar (https://avatars.githubusercontent.com/…), or an ipfs:// link. Links to imgur.com pages or other sites don't work.";
  if ([...a].length > LIMITS.avatar || CONTROL.test(a) || /[ <>"'`\\()]/.test(a)) return bad;
  const ok =
    (a.startsWith("ipfs://") && a.length > 7) ||
    (a.startsWith("data:image/svg+xml;base64,") && a.length > 26 && plainSvg(a.slice(26))) ||
    (a.startsWith("https://avatars.githubusercontent.com/") && a.length > 38) ||
    (a.startsWith("https://i.imgur.com/") && a.length > 20);
  return ok ? null : bad;
}

/** Where page photos are fetched from: the hosts the realm accepts (checkAvatar). */
export const IPFS_GATEWAY = "https://ipfs.filebase.io/ipfs/";
export const AVATAR_HOSTS = ["https://avatars.githubusercontent.com", "https://i.imgur.com", "https://ipfs.filebase.io"] as const;

/**
 * The address to load a page photo from, or "" to draw no photo. A home realm
 * that is not a Noren page can expose any text as its photo, so the rule the
 * realm enforces is checked again here before a visitor's browser fetches it.
 */
export function avatarSrc(a: string): string {
  if (!a || checkAvatar(a) !== null) return "";
  return a.startsWith("ipfs://") ? IPFS_GATEWAY + a.slice("ipfs://".length) : a;
}

/** A page link (noren/v1 profile.gno): an optional group heading, and archived links stay stored but hidden. */
export type Link = { label: string; url: string; group?: string; archived?: boolean };

/** One link per line: "label\turl", or "label\turl\tgroup\tflags" with a group or archived. */
export function encodeLinks(links: Link[]): string {
  return links
    .map((l) => {
      const line = `${l.label}\t${l.url}`;
      return l.group || l.archived ? `${line}\t${l.group ?? ""}\t${l.archived ? "archived" : ""}` : line;
    })
    .join("\n");
}

export function decodeLinks(s: string): Link[] {
  if (!s) return [];
  return s.split("\n").map((line) => {
    const f = line.split("\t");
    const link: Link = { label: f[0] ?? "", url: f[1] ?? "" };
    if (f.length >= 4) {
      if (f[2]) link.group = f[2];
      if (f[3] === "archived") link.archived = true;
    }
    return link;
  });
}

/** The links a page shows, grouped: ungrouped first, then each group in order of its first link. */
export function groupLinks(links: Link[]): { name: string; links: Link[] }[] {
  const groups: { name: string; links: Link[] }[] = [];
  for (const l of links) {
    if (l.archived) continue;
    const name = l.group ?? "";
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push((g = { name, links: [] }));
    g.links.push(l);
  }
  const top = groups.findIndex((g) => g.name === "");
  if (top > 0) groups.unshift(...groups.splice(top, 1));
  return groups;
}

/**
 * gno.land's free names (r/sys/namereg/v0, read on mainnet and onyx
 * 2026-12-08): "nym-", 5 to 13 lowercase letters, exactly 3 digits; the
 * letters must not start with a reserved prefix.
 */
export const NYM_RESERVED_PREFIXES = ["gno", "gl", "atom", "atone", "photon", "cosmos"];

export function checkNymStem(stem: string): string | null {
  if (!/^[a-z]{5,13}$/.test(stem)) return "Use 5 to 13 lowercase letters (a–z).";
  const p = NYM_RESERVED_PREFIXES.find((r) => stem.startsWith(r));
  if (p) return `Names can't start with "${p}".`;
  return null;
}

export function checkNymDigits(d: string): string | null {
  return /^\d{3}$/.test(d) ? null : "End with exactly 3 digits, like 001.";
}

export function isAddress(s: string): boolean {
  return /^g1[02-9ac-hj-np-z]{38}$/.test(s);
}

export function isNymName(s: string): boolean {
  return /^nym-[a-z]{5,13}\d{3}$/.test(s);
}

export function shortAddress(a: string): string {
  return a.length > 14 ? `${a.slice(0, 7)}…${a.slice(-4)}` : a;
}

/** Turns a number of days into a goal length in blocks, within hub limits. */
export function daysToBlocks(days: number, blockSeconds: number): number {
  const blocks = Math.round((days * 86_400) / blockSeconds);
  return Math.min(HUB.maxGoalBlocks, Math.max(HUB.minGoalBlocks, blocks));
}

export function blocksToDays(blocks: number, blockSeconds: number): number {
  return (blocks * blockSeconds) / 86_400;
}
