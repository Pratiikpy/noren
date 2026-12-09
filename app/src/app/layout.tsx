import type { Metadata, Viewport } from "next";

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

export const viewport: Viewport = { themeColor: "#fffaf3", colorScheme: "light" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* The Japanese fonts are served in unicode-range slices by Google Fonts, so only used glyphs load. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=M+PLUS+Rounded+1c:wght@500;700;800&family=Zen+Maru+Gothic:wght@500;700;900&family=Figtree:wght@400;500;600;700&display=swap"
        />
      </head>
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
