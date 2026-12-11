import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import localFont from "next/font/local";

import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { Sprite } from "@/components/Sprite";
import { Toaster } from "@/components/Toast";
import { siteUrl } from "@/lib/config";

import "./globals.css";

const DESCRIPTION =
  "One lovely page for your links, tips, goals and guestbook. It fills your official gno.land profile and lives in your own corner of the chain, where Noren can't shut it down or take a cut.";

export const metadata: Metadata = {
  title: { default: "Noren 暖簾 · your little page on gno.land", template: "%s · Noren 暖簾" },
  description: DESCRIPTION,
  metadataBase: new URL(siteUrl()),
  openGraph: { type: "website", siteName: "Noren 暖簾", title: "Noren 暖簾 · your little page on gno.land", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Noren 暖簾 · your little page on gno.land", description: DESCRIPTION },
};

// Fonts are served from this site (next/font), so no visitor request goes to
// Google and the CSP needs no font host. The two Japanese faces are subsets
// built by scripts/subset-fonts.py: Latin, kana, CJK punctuation and the kanji
// the interface uses, three small files instead of hundreds of @font-face
// slices. Other kanji a user types fall back to the system's Japanese font.
const round = localFont({
  src: [{ path: "./fonts/mplus-rounded-800.woff2", weight: "700 900", style: "normal" }],
  display: "swap",
  variable: "--font-round",
  fallback: ["system-ui", "sans-serif"],
});
const maru = localFont({
  src: [
    { path: "./fonts/zen-maru-500.woff2", weight: "300 600", style: "normal" },
    { path: "./fonts/zen-maru-700.woff2", weight: "700 900", style: "normal" },
  ],
  display: "swap",
  // Only Japanese characters in body text use it, so it doesn't compete with
  // the heading and body fonts for the first paint.
  preload: false,
  variable: "--font-maru",
  fallback: ["system-ui", "sans-serif"],
});
const figtree = Figtree({ weight: ["400", "500", "600", "700"], subsets: ["latin"], display: "swap", variable: "--font-figtree" });

export const viewport: Viewport = { themeColor: "#fffaf3", colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${round.variable} ${maru.variable} ${figtree.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Sprite />
        <Nav />
        {children}
        <Footer />
        <Toaster />
      </body>
    </html>
  );
}
