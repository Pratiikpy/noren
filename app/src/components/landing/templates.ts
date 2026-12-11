// The five curtain templates shown on the landing page. Each one is a page
// card drawn by the same component that draws live pages, filled with an
// illustrative creator so visitors can see what a finished page looks like.
// They are labelled as templates wherever they appear; nothing here claims to
// be a real account.

import type { PageCardData } from "@/components/PageCard";
import type { HubPage } from "@/lib/views";

const GNOT = 1_000_000;
/** Block height the template goals are measured against. */
const NOW = 1_000_000;
/** Seconds per block assumed for template deadlines. */
const BLOCK_SECONDS = 5;
const day = (n: number) => Math.round((n * 86_400) / BLOCK_SECONDS);

type Sample = {
  name: string;
  handle: string;
  bio: string;
  theme: string;
  unit: string;
  links: [string, string][];
  supporters: number;
  reactions: [number, number, number, number];
  goal?: { title: string; target: number; raised: number; backers: number; largest: number; days: number };
  wish?: { name: string; icon: string; cost: number; covered: number };
};

function hubOf(s: Sample): HubPage {
  return {
    owner: "", unit: s.unit, priceUgnot: GNOT, thanks: "", listed: true, openedAt: 0,
    supporters: s.supporters, tippedUgnot: 0, withdrawnUgnot: 0, reactions: s.reactions,
    recent: [], goals: s.goal ? 1 : 0, paidLinks: [], emaCount: 0, height: NOW, emaSupportersOnly: false, settling: [],
    goal: s.goal
      ? {
          id: 1, title: s.goal.title, targetUgnot: s.goal.target * GNOT, raisedUgnot: s.goal.raised * GNOT,
          refundedUgnot: 0, backers: s.goal.backers, largestUgnot: s.goal.largest * GNOT,
          deadline: NOW + day(s.goal.days), status: "open",
        }
      : null,
    wishes: s.wish ? [{ name: s.wish.name, icon: s.wish.icon, costUgnot: s.wish.cost * GNOT, coveredUgnot: s.wish.covered * GNOT }] : [],
  };
}

function card(s: Sample): PageCardData {
  return {
    name: s.name, bio: s.bio, avatar: "", theme: s.theme,
    links: s.links.map(([l, u]) => `${l}\t${u}`).join("\n"),
    social: "",
    layout: "",
    hidden: "",
    address: "", handle: s.handle, hub: hubOf(s), ema: [], height: NOW, blockSeconds: BLOCK_SECONDS,
  };
}

export const TEMPLATES: { theme: string; label: string; data: PageCardData }[] = [
  {
    theme: "sakura", label: "Sakura 桜",
    data: card({
      name: "Hana Mori", handle: "nym-hanamori001", theme: "sakura", unit: "matcha",
      bio: "Illustrator of tiny gnomes. Sticker packs, speedpaints and a zine now and then.",
      links: [["Sticker shop", "https://example.com/shop"], ["Speedpaints", "https://example.com/videos"]],
      supporters: 23, reactions: [41, 18, 12, 9],
      goal: { title: "New drawing tablet", target: 100, raised: 62, backers: 23, largest: 10, days: 12 },
    }),
  },
  {
    theme: "sora", label: "Sora 空",
    data: card({
      name: "Kenji Arai", handle: "nym-kenjiarai777", theme: "sora", unit: "coffee",
      bio: "Lo-fi beats made on a Game Boy. A new tape every month.",
      links: [["New tape: Rain Arcade", "https://example.com/tape"], ["Live set Friday", "https://example.com/live"]],
      supporters: 41, reactions: [30, 22, 4, 19],
      wish: { name: "Cassette deck repair", icon: "music", cost: 20, covered: 14 },
    }),
  },
  {
    theme: "matcha", label: "Matcha 抹茶",
    data: card({
      name: "Mira", handle: "nym-mirabuild042", theme: "matcha", unit: "onigiri",
      bio: "Realm builder. Writing a field guide to interrealm calls.",
      links: [["My realms on gno.land", "https://gno.land"], ["Field guide draft", "https://example.com/guide"]],
      supporters: 57, reactions: [12, 31, 8, 6],
      goal: { title: "Field guide print run", target: 200, raised: 68, backers: 57, largest: 15, days: 21 },
    }),
  },
  {
    theme: "yuzu", label: "Yuzu 柚子",
    data: card({
      name: "Sora Tea House", handle: "nym-soratea108", theme: "yuzu", unit: "matcha",
      bio: "A tiny tea stand in Kyoto. Tip a cup, get a seal.",
      links: [["Today's menu", "https://example.com/menu"], ["Find the stand", "https://example.com/map"]],
      supporters: 19, reactions: [25, 7, 33, 5],
    }),
  },
  {
    theme: "fuji", label: "Fuji 藤",
    data: card({
      name: "Aiko", handle: "nym-aikopixel256", theme: "fuji", unit: "dango",
      bio: "Kawaii pixel art. Commission sheet inside.",
      links: [["Pixel gallery", "https://example.com/pixels"], ["Commission sheet", "https://example.com/c"]],
      supporters: 28, reactions: [19, 27, 3, 14],
      goal: { title: "Pixel zine #3", target: 60, raised: 30, backers: 28, largest: 5, days: 9 },
    }),
  },
];

/** A blank page for the "try it" preview, in a given curtain. */
export function tryCard(name: string, theme: string): PageCardData {
  const stem = name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 13) || "yourname";
  return card({
    name: name.trim() || "Your name", handle: `nym-${stem}001`, theme, unit: "matcha", bio: "",
    links: [["My shop", "https://example.com/shop"], ["My videos", "https://example.com/videos"]],
    supporters: 0, reactions: [0, 0, 0, 0],
  });
}
