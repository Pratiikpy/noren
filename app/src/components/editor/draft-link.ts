// A draft carried in a link, so a page filled in on a phone can be opened and
// published on a computer (audit UXC-8). The draft travels in the URL's
// fragment, which browsers never send to a server: nothing is stored anywhere.
//
// A link can come from anyone, so what it carries is untrusted: every field
// is read with its type and bounds, and anything unknown falls back to the
// empty value. The editor still validates the restored draft before publish.

import { LIMITS, THEMES, UNITS, type Link, type ThemeKey, type UnitKey } from "@/lib/gno";
import { BLOCKS, type BlockKey } from "@/lib/blocks";
import { LAYOUTS, type LayoutKey, type Social } from "@/lib/social";

import type { Draft } from "./draft";

const KEY = "draft=";
const VERSION = 1;
/** The longest fragment read; a full page with every link is about a third of it. */
const MAX_FRAGMENT = 32_000;
/** Generous bounds on what is read, so a hostile link cannot fill the editor. */
const MAX_TEXT = 4_000;
const MAX_ITEMS = 64;

function toBase64Url(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): string | null {
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** The editor's address with the draft in its fragment. */
export function draftLink(origin: string, draft: Draft): string {
  return `${origin}/make#${KEY}${toBase64Url(JSON.stringify({ v: VERSION, d: draft }))}`;
}

const text = (v: unknown, max = MAX_TEXT): string => (typeof v === "string" ? v.slice(0, max) : "");
const oneOf = <K extends string>(v: unknown, keys: readonly K[], fallback: K): K => (typeof v === "string" && (keys as readonly string[]).includes(v) ? (v as K) : fallback);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v.slice(0, MAX_ITEMS) : []);
const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function readLink(v: unknown): Link | null {
  const o = record(v);
  const label = text(o.label, LIMITS.label * 4);
  const url = text(o.url, LIMITS.url * 2);
  if (!label && !url) return null;
  const group = text(o.group, LIMITS.group * 4);
  return { label, url, ...(group ? { group } : {}), ...(o.archived === true ? { archived: true } : {}) };
}

function readSocial(v: unknown): Social | null {
  const o = record(v);
  const kind = text(o.kind, 32);
  const url = text(o.url, LIMITS.url * 2);
  return kind && url ? { kind, url } : null;
}

/** The draft a link carries, read field by field, or null if the fragment holds none. */
export function readDraftLink(fragment: string): Draft | null {
  const hash = fragment.startsWith("#") ? fragment.slice(1) : fragment;
  if (!hash.startsWith(KEY) || hash.length > MAX_FRAGMENT) return null;
  const json = fromBase64Url(hash.slice(KEY.length));
  if (json === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  const top = record(parsed);
  if (top.v !== VERSION) return null;
  const d = record(top.d);
  const themes = THEMES.map((t) => t.key) as ThemeKey[];
  const units = UNITS.map((u) => u.key) as UnitKey[];
  const layouts = LAYOUTS.map((l) => l.key) as LayoutKey[];
  const blocks = BLOCKS.map((b) => b.key) as BlockKey[];
  return {
    name: text(d.name),
    bio: text(d.bio),
    avatar: text(d.avatar),
    theme: oneOf(d.theme, themes, themes[0]),
    links: list(d.links).map(readLink).filter((l): l is Link => l !== null),
    social: list(d.social).map(readSocial).filter((s): s is Social => s !== null),
    layout: oneOf(d.layout, layouts, "stack" as LayoutKey),
    hidden: [...new Set(list(d.hidden).filter((k): k is BlockKey => typeof k === "string" && (blocks as string[]).includes(k)))],
    unit: oneOf(d.unit, units, units[0]),
    price: text(d.price, 32),
    thanks: text(d.thanks),
    listed: d.listed !== false,
    nymStem: text(d.nymStem, 64),
    nymDigits: text(d.nymDigits, 16),
    useAddress: d.useAddress === true,
  };
}

/** The editor's address without the draft, once it has been restored or discarded. */
export function withoutDraft(href: string): string {
  const i = href.indexOf("#");
  return i < 0 ? href : href.slice(0, i);
}
