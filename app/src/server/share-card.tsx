import "server-only";

// The share card (F18): a 1200×630 picture of someone's Noren page for link
// previews. gnoweb's own preview is the generic gno.land logo, so a link to
// a page says nothing about it; this card shows the page.

import { ImageResponse } from "next/og";

import { resolvePage } from "@/lib/chain";
import { gnot, THEMES, UNITS } from "@/lib/gno";
import { md } from "@/lib/text";

import { fetchPhoto } from "./safe-image";

export const CARD_SIZE = { width: 1200, height: 630 };

const FONT_TIMEOUT_MS = 8_000;
const fontCache = new Map<string, Promise<ArrayBuffer | null>>();

/**
 * A TrueType subset of a Google font holding only the characters the card
 * uses (the Japanese faces are large). Fetched by the server, never by
 * visitors, and kept in memory.
 */
function font(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  const chars = [...new Set(text)].sort().join("");
  const key = `${family}|${weight}|${chars}`;
  let p = fontCache.get(key);
  if (!p) {
    p = (async () => {
      const css = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&text=${encodeURIComponent(chars)}`, {
        signal: AbortSignal.timeout(FONT_TIMEOUT_MS),
      }).then((r) => (r.ok ? r.text() : ""));
      const src = /src: url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\) format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
      if (!src) return null;
      const res = await fetch(src, { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) });
      return res.ok ? await res.arrayBuffer() : null;
    })().catch(() => null);
    if (fontCache.size > 200) fontCache.clear();
    fontCache.set(key, p);
  }
  return p;
}

function clip(s: string, n: number): string {
  const chars = [...s];
  return chars.length > n ? `${chars.slice(0, n - 1).join("")}…` : s;
}

/** The card for a handle, or a plain Noren card when there is no such page. */
export async function shareCard(handle: string): Promise<ImageResponse> {
  const page = await resolvePage(handle).catch(() => null);
  const f = page?.fields;
  const hub = page?.hub;
  const theme = THEMES.find((t) => t.key === f?.theme) ?? THEMES[0];
  const shown = page?.name || (handle.startsWith("g1") ? `${handle.slice(0, 10)}…${handle.slice(-4)}` : handle);
  const name = clip(f?.name || shown, 28);
  const bio = clip(f?.bio || (page ? "A little page on gno.land." : "Little pages on gno.land. Your page, your namespace, your fans."), 110);
  const unit = UNITS.find((u) => u.key === hub?.unit);
  const chips = hub
    ? [
        `${hub.supporters} supporter${hub.supporters === 1 ? "" : "s"}`,
        unit ? `${unit.emoji} ${gnot(hub.priceUgnot)} GNOT a ${unit.name}` : "",
        hub.goal && hub.goal.status === "open" ? `${Math.min(100, Math.round((hub.goal.raisedUgnot / Math.max(1, hub.goal.targetUgnot)) * 100))}% to “${clip(md(hub.goal.title), 24)}”` : "",
      ].filter(Boolean)
    : [];
  const path = `gno.land/u/${shown}`;
  const photo = f?.avatar ? await fetchPhoto(f.avatar) : null;
  const initial = [...name.trim()][0]?.toUpperCase() ?? "暖";

  const text = `${name}${bio}${path}${chips.join("")}${initial}Noren暖簾 on gno.land0123456789%Tip, back a goal or hang a wish. It goes straight to their wallet, with 0% taken.`;
  const [round, body] = await Promise.all([font("M PLUS Rounded 1c", 800, text), font("Zen Maru Gothic", 500, text)]);
  const fonts = [
    ...(round ? [{ name: "Round", data: round, weight: 800 as const, style: "normal" as const }] : []),
    ...(body ? [{ name: "Body", data: body, weight: 500 as const, style: "normal" as const }] : []),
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
    { ...CARD_SIZE, fonts, headers: { "cache-control": "public, max-age=300, s-maxage=300" } },
  );
}
