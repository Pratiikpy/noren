import type { NextConfig } from "next";
import { HTML_LIMITED_BOT_UA_RE } from "next/dist/shared/lib/router/utils/html-bots";

// Security headers for every response (ADR-20; node_modules/next/dist/docs,
// guides, content-security-policy.md). Scripts may come only from this site.
// Network requests may go only to this site and the chain's RPC and indexer,
// which also limits where injected script could send anything. Images may come
// from any https host, because page photos are links the owner chooses.

const isDev = process.env.NODE_ENV === "development";

function origin(url: string | undefined, fallback: string): string {
  try {
    return new URL(url || fallback).origin;
  } catch {
    return new URL(fallback).origin;
  }
}

const rpc = origin(process.env.NEXT_PUBLIC_RPC_URL, "https://rpc.onyx.testnets.gno.land:443");
const indexer = origin(process.env.INDEXER_URL, "https://indexer.onyx.testnets.gno.land/graphql/query");

const csp = [
  "default-src 'self'",
  // Next streams each page as inline scripts, and Partial Prerendering cannot
  // carry a nonce, so inline scripts are allowed; scripts from any other host
  // are not. SRI with 'self' alone was tried and blocked hydration (ADR-20).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  // React style={{}} attributes need inline styles; they cannot run script.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self'",
  `connect-src 'self' ${rpc} ${rpc.replace(/^http/, "ws")} ${indexer}`,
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
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
