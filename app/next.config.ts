import type { NextConfig } from "next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

import { config } from "./src/lib/config";
import { AVATAR_HOSTS } from "./src/lib/gno";

// Security headers for every response (ADR-20; node_modules/next/dist/docs,
// guides, content-security-policy.md). Script files may come only from this
// site, but inline scripts are allowed (see script-src), so the CSP is a
// second line behind the real defence: no place where chain or user text
// becomes HTML (SECURITY.md S-9). Network requests may go only to this site
// and the chain's RPC nodes; images only from this site and the three photo hosts
// the realm accepts (AVATAR_HOSTS), so injected script could not send data
// out through either. A top-level navigation cannot be limited by CSP.

const isDev = process.env.NODE_ENV === "development";

function origin(url: string | undefined, fallback: string): string {
  try {
    return new URL(url || fallback).origin;
  } catch {
    return new URL(fallback).origin;
  }
}

// Every RPC node the browser may read from: the same list the app rotates
// through (config.rpcUrls), so a fallback node is never blocked here.
const rpcOrigins = [...new Set(config.rpcUrls.map((u) => origin(u, "https://rpc.onyx.testnets.gno.land:443")))];
const rpc = rpcOrigins.flatMap((o) => [o, o.replace(/^http/, "ws")]).join(" ");

const csp = [
  "default-src 'self'",
  // Next streams each page as inline scripts, and Partial Prerendering cannot
  // carry a nonce, so inline scripts are allowed; scripts from any other host
  // are not. SRI with 'self' alone was tried and blocked hydration (ADR-20).
  // 'wasm-unsafe-eval' lets WebAssembly compile, which the Adena wallet's own
  // script on the page needs; it does not allow JavaScript eval.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  // React style={{}} attributes need inline styles; they cannot run script.
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${AVATAR_HOSTS.join(" ")}`,
  "font-src 'self'",
  // The indexer is read by the server only, so the browser does not need it.
  `connect-src 'self' ${rpc}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

// Link-preview fetchers that read <head> without running JavaScript must get
// the share card's tags in <head> (generate-metadata.md, "Streaming
// metadata"). Next's own list covers Facebook, X, LinkedIn, Slack, Discord,
// WhatsApp and Telegram; these are the ones it lacks.
const previewBots = new RegExp(`${HTML_LIMITED_BOT_UA_RE.source}|Cardyb|Mastodon|Embedly|Iframely|Pinterest`, "i");

const nextConfig: NextConfig = {
  htmlLimitedBots: previewBots,
  cacheComponents: true,
  partialPrefetching: true,
  // A separate output folder lets a production build be checked while the dev server runs.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // HTTPS only, from the first visit on; the dev server runs on plain http.
          ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
