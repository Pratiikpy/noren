import "server-only";

// The share card (F18): a 1200×630 picture of someone's Noren page for link
// previews. gnoweb's own preview is the generic gno.land logo, so a link to
// a page says nothing about it; this card shows the page.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { resolvePage, type ResolvedPage } from "@/lib/chain";
import { gnot, THEMES, UNITS } from "@/lib/gno";
import { md } from "@/lib/text";

import { fetchPhoto } from "./safe-image";

export const CARD_SIZE = { width: 1200, height: 630 };

/**
 * The two faces, shipped with the server (SIL OFL 1.1, fonts/OFL.txt), read
 * once per process. Nothing is fetched from a font service per card.
 */
let fontsOnce: Promise<{ round: ArrayBuffer; body: ArrayBuffer }> | null = null;
function fonts() {
  // A failed read is tried again on the next card instead of failing every card until a restart.
  fontsOnce ??= (async () => {
    const dir = join(process.cwd(), "src", "server", "fonts");
    const [round, body] = await Promise.all([readFile(join(dir, "MPLUSRounded1c-ExtraBold.ttf")), readFile(join(dir, "ZenMaruGothic-Medium.ttf"))]);
    const ab = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    return { round: ab(round), body: ab(body) };
  })();
  fontsOnce.catch(() => {
    fontsOnce = null;
  });
  return fontsOnce;
}

/** Finished cards per page, for five minutes, so repeat previews cost nothing. */
const CARD_MS = 5 * 60_000;
const CARD_ENTRIES = 300;
const cards = new Map<string, { at: number; png: Promise<ArrayBuffer> }>();

function clip(s: string, n: number): string {
  const chars = [...s];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : s;
}

const PNG_HEADERS = { "content-type": "image/png", "cache-control": "public, max-age=300, s-maxage=300" };
/** A stand-in card while gno.land is slow: never kept long by previews or by this server. */
const FALLBACK_HEADERS = { "content-type": "image/png", "cache-control": "public, max-age=30, s-maxage=30" };
/** Preview bots give up after a few seconds; past this the generic card answers instead. */
const READ_BUDGET_MS = 2_500;

/**
 * The card for a handle. A handle with no page gets one fixed Noren card, so
 * nothing typed into a URL is ever drawn, and only real pages cost a render.
 */
export async function shareCard(handle: string): Promise<Response> {
  // A finished card for this handle answers without reading the chain again.
  const hit = cards.get(`h:${handle}`);
  if (hit && Date.now() - hit.at < CARD_MS) return new Response(await hit.png, { headers: PNG_HEADERS });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => {
    timer = setTimeout(() => resolve("late"), READ_BUDGET_MS);
  });
  const read = await Promise.race([resolvePage(handle).then((p) => ({ p }), () => "failed" as const), late]).finally(() => clearTimeout(timer));
  if (read === "late" || read === "failed") {
    const generic = await cardFor(null);
    return new Response(await generic.arrayBuffer(), { headers: FALLBACK_HEADERS });
  }
  return cardFor(read.p, read.p ? `h:${handle}` : "");
}

/** The fixed Noren card, rendered once and then served from memory. */
export function genericCard(): Promise<Response> {
  return cardFor(null);
}

async function cardFor(page: ResolvedPage | null, key = page ? page.address : ""): Promise<Response> {
  const hit = cards.get(key);
  if (hit && Date.now() - hit.at < CARD_MS) return new Response(await hit.png, { headers: PNG_HEADERS });
  const png = render(page).then((r) => r.arrayBuffer());
  if (cards.size >= CARD_ENTRIES) cards.delete(cards.keys().next().value as string);
  cards.set(key, { at: Date.now(), png });
  png.catch(() => cards.delete(key));
  return new Response(await png, { headers: PNG_HEADERS });
}

async function render(page: ResolvedPage | null): Promise<ImageResponse> {
  const f = page?.fields;
  const hub = page?.hub;
  const theme = THEMES.find((t) => t.key === f?.theme) ?? THEMES[0];
  const shown = page?.name || (page ? `${page.address.slice(0, 10)}…${page.address.slice(-4)}` : "");
  const name = clip(f?.name || shown || "Noren 暖簾", 28);
  const bio = clip(f?.bio || (page ? "A little page on gno.land." : "Little pages on gno.land. Your page, your namespace, your fans."), 110);
  const unit = UNITS.find((u) => u.key === hub?.unit);
  const chips = hub
    ? [
        `${hub.supporters} supporter${hub.supporters === 1 ? "" : "s"}`,
        unit ? `${unit.emoji} ${gnot(hub.priceUgnot)} GNOT a ${unit.name}` : "",
        hub.goal && hub.goal.status === "open" ? `${Math.min(100, Math.round((hub.goal.raisedUgnot / Math.max(1, hub.goal.targetUgnot)) * 100))}% to “${clip(md(hub.goal.title), 24)}”` : "",
      ].filter(Boolean)
    : [];
  const path = page ? `gno.land/u/${clip(shown, 40)}` : "your page on gno.land";
  const photo = f?.avatar ? await fetchPhoto(f.avatar) : null;
  const initial = [...name.trim()][0]?.toUpperCase() ?? "暖";

  const { round, body } = await fonts();
  const fontList = [
    { name: "Round", data: round, weight: 800 as const, style: "normal" as const },
    { name: "Body", data: body, weight: 500 as const, style: "normal" as const },
  ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fffaf3", fontFamily: "Body" }}>
        <div style={{ height: 170, background: theme.light, display: "flex", position: "relative", padding: "0 60px" }}>
          <div style={{ position: "absolute", left: 48, right: 48, top: 0, height: 14, background: "#8a6238", borderRadius: "0 0 8px 8px" }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} style={{ flex: 1, height: 96, marginTop: 14, marginRight: i < 4 ? 10 : 0, borderRadius: "0 0 18px 18px", background: i === 2 ? "#ffffff" : theme.curtain }} />
          ))}
        </div>
        <div style={{ display: "flex", padding: "0 64px", marginTop: -70, alignItems: "flex-end" }}>
          <div style={{ width: 168, height: 168, borderRadius: 999, border: "8px solid #ffffff", background: theme.accent, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", boxShadow: "0 14px 30px rgba(60,20,40,.25)" }}>
            {photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} width={152} height={152} style={{ objectFit: "cover" }} alt="" />
            ) : (
              <div style={{ fontFamily: "Round", fontSize: 84, color: "#ffffff" }}>{initial}</div>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginLeft: 32, marginBottom: 14 }}>
            <div style={{ fontFamily: "Round", fontSize: 64, color: "#2a2440", lineHeight: 1.05 }}>{name}</div>
            <div style={{ fontSize: 28, color: "#6b6380", marginTop: 6 }}>{path}</div>
          </div>
        </div>
        <div style={{ display: "flex", padding: "26px 64px 0", fontSize: 32, color: "#4a4360", lineHeight: 1.35 }}>{bio}</div>
        <div style={{ display: "flex", flexWrap: "wrap", padding: "22px 64px 0" }}>
          {chips.map((c) => (
            <div key={c} style={{ display: "flex", fontSize: 26, padding: "8px 20px", marginRight: 14, borderRadius: 999, border: `3px solid ${theme.accent}`, color: "#2a2440", background: "#ffffff" }}>{c}</div>
          ))}
        </div>
        {hub && (
          <div style={{ display: "flex", padding: "26px 64px 0", fontSize: 26, color: "#6b6380" }}>
            Tip, back a goal or hang a wish. It goes straight to their wallet, with 0% taken.
          </div>
        )}
        <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 64px 36px" }}>
          <div style={{ display: "flex", fontFamily: "Round", fontSize: 34, color: "#2a2440" }}>
            Noren <span style={{ color: "#df4a3d", marginLeft: 10 }}>暖簾</span>
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#6b6380" }}>on gno.land</div>
        </div>
      </div>
    ),
    { ...CARD_SIZE, fonts: fontList },
  );
}
