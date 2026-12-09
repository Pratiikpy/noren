import type { Metadata, Viewport } from "next";
import { Figtree, M_PLUS_Rounded_1c, Zen_Maru_Gothic } from "next/font/google";

import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { Sprite } from "@/components/Sprite";
import { Toaster } from "@/components/Toast";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Noren 暖簾 · your little page on gno.land", template: "%s · Noren 暖簾" },
  description:
    "One lovely page for your links, tips, goals and guestbook. It fills your official gno.land profile, lives in your own corner of the chain, and nobody can shut it down or take a cut.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
};

// Self-hosted at build time (next/font), so no visitor request goes to Google
// and the CSP needs no font or style hosts. The Japanese glyphs come in
// unicode-range slices, so a page loads only the slices it uses; preloading is
// off for the Japanese faces because every slice would be preloaded.
const round = M_PLUS_Rounded_1c({ weight: ["500", "700", "800"], subsets: ["latin"], display: "swap", preload: false, variable: "--font-round" });
const maru = Zen_Maru_Gothic({ weight: ["500", "700", "900"], subsets: ["latin"], display: "swap", preload: false, variable: "--font-maru" });
const figtree = Figtree({ weight: ["400", "500", "600", "700"], subsets: ["latin"], display: "swap", variable: "--font-figtree" });

export const viewport: Viewport = { themeColor: "#fffaf3", colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${round.variable} ${maru.variable} ${figtree.variable}`}>
      <body>
        <Sprite />
        <Nav />
        {children}
        <Footer />
        <Toaster />
      </body>
    </html>
  );
}
