import Link from "next/link";
import { Suspense } from "react";

import { Koban } from "@/components/Koban";
import { ClaimForm, Gallery, GoalDemo, HeroScene, Petals, TryIt } from "@/components/landing/Islands";
import { LiveCounts, LiveCountsPlaceholder } from "@/components/landing/LiveCounts";
import { Icon } from "@/components/Sprite";
import { config, isTestnet } from "@/lib/config";

const MARQUEE: [string, string][] = [
  ["No Noren account to tip", "かんたん"],
  ["0% Noren fees", "手数料ゼロ"],
  ["Yours, on chain", "ずっと"],
  ["Ema wall", "絵馬"],
  ["Fan seals", "応援"],
  ["Quick edits", "らくらく"],
  ["Goals with refunds", "目標"],
  ["No name fee", "名前"],
];

const BLOCKS: { icon: string; title: string; text: string; tag: string; off?: boolean }[] = [
  { icon: "link", title: "Links", text: "Shop, videos, socials. Reorder, remove, import from your old page.", tag: "on chain" },
  { icon: "lock", title: "Paid links", text: "A link that unlocks after a small GNOT payment.", tag: "on chain" },
  { icon: "matcha", title: "Tips", text: "Your own cute unit, a message, straight to your wallet.", tag: "on chain" },
  { icon: "seal", title: "Supporter seals", text: "Every supporter wears your 応援 (ōen, “cheering you on”) seal on their own page.", tag: "on chain" },
  { icon: "target", title: "Goals", text: "All-or-nothing with a deadline. Missed goals refund backers.", tag: "on chain" },
  { icon: "gift", title: "Wishlist", text: "Small goals that show exactly what support buys.", tag: "on chain" },
  { icon: "ema", title: "Ema wall", text: "A guestbook of little wishes, like the wooden ema plaques at a shrine. Pin your favourite, hide any.", tag: "on chain" },
  { icon: "sakura", title: "Reactions", text: "Four little reactions. Each wallet can leave one of each.", tag: "on chain" },
  { icon: "key", title: "Quick edits", text: "Edit without a wallet pop-up each time. The key works only on your page, can't send your GNOT anywhere, spends at most 0.5 GNOT a day on fees, and expires.", tag: "gno.land native" },
  { icon: "bell", title: "Alerts", text: "Telegram or Discord pings for tips and wishes.", tag: "optional helper", off: true },
  { icon: "card", title: "Share kit", text: "A QR for your stall, zine or stream.", tag: "optional helper", off: true },
  { icon: "lantern", title: "Discover", text: "Get found on the Noren street, the page directory. Opt in or out anytime.", tag: "on chain" },
];

const FAQ: [string, string][] = [
  ["Do I need to code?", "No. You fill in a form, Noren writes your tiny home realm, and you approve it once in Adena."],
  ["Why is my name “nym-something123”?", "That is gno.land's own free naming rule: “nym-”, 5 to 13 letters, then 3 digits. Other names are given out by gno.land's GovDAO. You can also skip a name and use your wallet address."],
  ...(isTestnet()
    ? ([
        ["What do fans need to tip me?", "No Noren account. They need the Adena wallet with a little GNOT. Noren links them to Adena and, on the testnet, to the free faucet if they don't have them yet."],
        ["Where do I get GNOT?", "On the testnet, GNOT is free: the faucet at faucet.gno.land sends test GNOT to your Adena address in about a minute. Opening a page needs about 1.6 GNOT."],
        ["Is this real money?", "Not here. This Noren runs on the gno.land testnet, where GNOT is test money with no cash value and the network can be reset. Pages, tips and goals work exactly as they do on mainnet."],
        ["Can I cash out my tips?", "Tips land in your own wallet the moment they are sent; Noren never holds them. On the testnet they are test GNOT, so there is nothing to cash out."],
      ] as [string, string][])
    : ([
        ["What do fans need to tip me?", "No Noren account. They need the Adena wallet with a little GNOT, and Noren links them to Adena if they don't have it yet."],
        ["Where do I get GNOT?", "GNOT is gno.land's coin. Buy it on an exchange that lists it, such as KuCoin, Kraken, MEXC or HTX, and withdraw it to your Adena address. Opening a page needs about 1.6 GNOT."],
        ["Is this real money?", "Yes. Noren runs on gno.land mainnet, so tips, pledges and paid links move real GNOT, straight from one wallet to another."],
        ["Can I cash out my tips?", "Tips land in your own wallet the moment they are sent; Noren never holds them. They are your GNOT, to keep, send or sell like any other."],
      ] as [string, string][])),
  ["Can I use it on my phone?", "Anyone can read a page on a phone. Opening a page, tipping and editing need the Adena wallet, which Noren is tested with as a browser extension on a computer."],
  ["Can I change or close my page later?", "Yes. Edit it anytime, hide any block, or take it off Discover. It lives in your own realm, so only you can change it. Like everything on a public chain, earlier versions stay in the chain's history."],
  ["What if I lose my wallet?", "Your page belongs to your wallet's key. Without it nobody can edit the page, including Noren. Keep your Adena recovery phrase somewhere safe."],
  ["Is anything private?", "No. Everything on a blockchain is public, so Noren never asks for emails or phone numbers. Wishes and messages are public too."],
  ["What if Noren goes away?", "Your page, tips, goals and wall keep working: they live in your namespace and in the hub on gno.land, and gno.land shows your page without our servers. Paid-link addresses and Telegram or Discord alerts depend on the Noren server and would stop."],
  ["What if a goal isn't reached?", "After the deadline, every backer can take their pledge back. The rule is part of the realm's public code."],
];

function Check({ bad = false }: { bad?: boolean }) {
  return <Icon name={bad ? "x" : "check"} style={{ color: bad ? "#9b2a22" : "var(--ok)" }} />;
}

export default function Home() {
  return (
    <main className="view on" id="main" tabIndex={-1}>
      <header className="hero">
        <div className="tate" aria-hidden="true">いらっしゃいませ</div>
        <Petals />
        <div className="in">
          <div>
            <span className="k"><b lang="ja">暖簾</b> noren</span>
            <h1 className="H1">Hang your noren.<em>Your gno.land page, with tips and goals.</em></h1>
            <p className="P">One lovely page for your links, tips, goals and guestbook. It fills your official gno.land profile and lives in your own corner of the chain, where Noren can&apos;t shut it down or take a cut.</p>
            <ClaimForm />
            <p className="hint">gno.land names look like <b>nym-hanamori001</b>: no name fee, one signature.</p>
            {isTestnet() && (
              <p className="hint">
                Noren runs on the gno.land testnet for now: GNOT here is test money, free from the <a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">faucet</a>, and the network can be reset.
              </p>
            )}
            <div className="ticks">
              <span><Icon name="sakura" />0% Noren fees</span>
              <span><Icon name="lantern" />About 2 minutes to open</span>
              <span><Icon name="home" />Yours, on chain</span>
            </div>
          </div>
          <HeroScene />
        </div>
      </header>

      <div className="marq" aria-hidden="true">
        <div className="track">
          {[...MARQUEE, ...MARQUEE].map(([en, jp], i) => (
            <span key={i}><Icon name="sakura" />{en} <i>{jp}</i></span>
          ))}
        </div>
      </div>

      <Suspense fallback={<LiveCountsPlaceholder />}>
        <LiveCounts />
      </Suspense>

      <section className="sec" id="l-templates"><div className="in">
        <div className="head"><span className="k"><b lang="ja">暖簾</b> curtains</span><h2 className="H2">Five curtains. One of them is you.</h2><p className="P">Each template is a full page. Pick one, swap in your name and links, and you&apos;re open.</p></div>
        <Gallery />
      </div></section>

      <section className="band b-sakura" id="l-tips"><div className="in">
        <div>
          <span className="k"><b lang="ja">投げ銭</b> tips</span>
          <h2 className="H2">Fans buy you a matcha. They get your seal.</h2>
          <p className="P">Pick what fans buy you: matcha, onigiri, dango, ramen or coffee. GNOT goes from their Adena wallet straight to yours, and every supporter gets your vermilion <span lang="ja">応援</span> (ōen, &ldquo;cheering you on&rdquo;) seal on their own page.</p>
          <Link className="btn b-ink" href="/nym-noren001">See a live page</Link>
        </div>
        <div className="vis">
          <span className="sample-tag" style={{ position: "absolute", left: "2%", top: 0, zIndex: 3 }}>Example</span>
          <div className="card" aria-hidden="true" style={{ left: "2%", top: "6%", width: "62%", transform: "rotate(-3deg)", textAlign: "center" }}>
            <h4>Buy Hana a matcha</h4>
            <div style={{ display: "flex", justifyContent: "center", gap: 8, margin: "6px 0 10px" }}>
              <span className="chip"><Icon name="matcha" />×1</span><span className="chip on"><Icon name="matcha" />×3</span><span className="chip"><Icon name="matcha" />×5</span>
            </div>
            <div style={{ display: "grid", placeItems: "center" }}><div className="stamp" style={{ width: 88, height: 88, fontSize: ".72rem" }}><div><b style={{ fontSize: "1.8rem" }}>応援</b>Fan #24</div></div></div>
          </div>
          <div className="card" aria-hidden="true" style={{ right: "2%", bottom: "4%", width: "56%", transform: "rotate(3deg)" }}>
            <h4>Recent supporters</h4>
            <div className="sups">
              <div className="sup"><span className="hanko">K</span><span className="st"><b>Kenji</b><small>bought 3 matcha</small></span></div>
              <div className="sup"><span className="hanko" style={{ background: "#4a6fa8" }}>M</span><span className="st"><b>Mira</b><small>&ldquo;Tablet fund!&rdquo;</small></span></div>
            </div>
          </div>
        </div>
      </div></section>

      <section className="band b-white rev" id="l-goals"><div className="in">
        <div>
          <span className="k"><b lang="ja">目標</b> goals</span>
          <h2 className="H2">Raise for a dream. Refunds are automatic.</h2>
          <p className="P">Set a goal and a deadline, and list what each wishlist item buys. Pledges are held by public code on gno.land. Hit the goal and it&apos;s yours; miss it and every backer can take their GNOT back, enforced by that code instead of a promise.</p>
          <Link className="btn b-ink" href="/make">Set a goal</Link>
        </div>
        <div className="vis" style={{ minHeight: 360 }}>
          <span className="sample-tag" style={{ position: "absolute", left: "2%", top: 0, zIndex: 3 }}>Example</span>
          {/* The refund pill hangs off the goal card itself, so it stays on it at every width. */}
          <div className="goal-anchor" aria-hidden="true">
            <GoalDemo raised={62} target={100} backers={23} days={12} />
            <div className="tagp"><Icon name="check" />Missed? Everyone can claim a refund</div>
          </div>
        </div>
      </div></section>

      <section className="sec" id="l-blocks"><div className="in">
        <div className="head"><span className="k"><b lang="ja">部品</b> blocks</span><h2 className="H2">Every block your page needs</h2><p className="P">Switch blocks on or off anytime. The ones marked &ldquo;on chain&rdquo; are enforced by gno.land itself, not by our servers.</p></div>
        <div className="blocks">
          {BLOCKS.map((b) => (
            <div className="bk" key={b.title}>
              <span className="ic"><Icon name={b.icon} className="ib" /></span>
              <b>{b.title}</b><p>{b.text}</p>
              <span className={`tag${b.off ? " off" : ""}`}>{b.tag}</span>
            </div>
          ))}
        </div>
      </div></section>

      <section className="sec" id="l-how" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b lang="ja">使い方</b> how it works</span><h2 className="H2">Open in three steps</h2></div>
        <div className="steps">
          <div className="st"><div className="n">1 <small aria-hidden="true">一</small></div><b>Pick your name</b><p>Choose a gno.land name like nym-hanamori001 (no name fee), or just use your address. Install Adena{isTestnet() ? " and get free test GNOT from the faucet" : ""}.</p></div>
          <div className="st"><div className="n">2 <small aria-hidden="true">二</small></div><b>Dress your curtain</b><p>Colours, photo, links and what fans buy you. The preview updates as you type.</p></div>
          <div className="st"><div className="n">3 <small aria-hidden="true">三</small></div><b>Open your page</b><p>One signature and about 1.6 GNOT of network fee and storage deposit with a new name (about 1.3 with a name you already have). Live in about a minute. Add a goal or a wishlist any time after.</p></div>
        </div>
        <TryIt />
      </div></section>

      <section className="sec" id="l-gno" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b lang="ja">仕組み</b> why it stays yours</span><h2 className="H2">Your page lives in your corner of the chain</h2><p className="P">Your page, tips, goals and wishes are public pieces on gno.land. Only paid-link addresses and alerts sit on a Noren server.</p></div>
        <div className="flow">
          <div className="node"><span className="ic"><Icon name="wallet" className="ib" /></span><b>Your wallet</b><code>Adena</code><p>You sign once. Quick edits can then update your page, but can&apos;t move your funds.</p></div>
          <div className="arrow" aria-hidden="true"><Icon name="arrow" style={{ width: 28, height: 28 }} /></div>
          <div className="node" style={{ background: "#fff5f7" }}><span className="ic"><Icon name="home" className="ib" /></span><b>Your home realm</b><code>r/nym-you001/home</code><p>A tiny program (a &ldquo;realm&rdquo;) in your own namespace holding your profile. Only you can change it.</p></div>
          <div className="arrow" aria-hidden="true"><Icon name="arrow" style={{ width: 28, height: 28 }} /></div>
          <div className="node"><span className="ic"><Icon name="lantern" className="ib" /></span><b>Your official page</b><code>gno.land/u/nym-you001</code><p>gno.land shows it on your profile, at an address only you control.</p></div>
        </div>
        <div className="hub">
          <Koban style={{ width: 84, display: "block", flex: "none" }} />
          <div>
            <b>The Noren hub</b>
            <p>Tips, goals and the wishing wall go through one shared program on gno.land whose code is public. It passes tips straight to your wallet, so Noren never holds them. Goal money is locked by that code and goes back to backers if the goal is missed.</p>
            <details className="dev">
              <summary>For developers</summary>
              <p>The hub accepts payments only from a person signing directly (<code>IsUserCall</code>), escapes every message before showing it, and is checked with <code>gno test</code> and gno.land&apos;s audit-pattern harness before each release. It has not had a third-party audit.</p>
            </details>
          </div>
        </div>
        <div className="story">
          <Koban face="worried" style={{ width: 80, display: "block", flex: "none" }} />
          <div><b>It already happened to another link page.</b><p>Bento.me was loved. Linktree bought it in 2023; in December 2025 its users got 57 days&apos; notice, and it closed on 13 Feb 2026. Profiles were deleted, and every bento.me link, printed QR codes included, now opens Linktree&apos;s homepage (<a href="https://roboin.io/article/2025/12/23/bento-shuts-down-the-end-of-a-simple-profile-link-aggregation-service" target="_blank" rel="noopener noreferrer">source</a>). A noren lives at an address only you control, so Noren can&apos;t do that to yours.</p></div>
        </div>
        <div className="two">
          <div className="lim bad"><h3>Rented link page</h3><ul><li><Check bad />The platform owns your page</li><li><Check bad />Can be bought and closed</li><li><Check bad />Fees can change anytime</li><li><Check bad />Refunds depend on trust</li></ul></div>
          <div className="lim good"><h3>Your noren</h3><ul><li><Check />Lives in your own namespace</li><li><Check />Only you can change it</li><li><Check />0% Noren fee, in public code</li><li><Check />Refunds enforced by the realm</li></ul></div>
        </div>
      </div></section>

      <section className="sec" id="l-pricing" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b lang="ja">料金</b> pricing</span><h2 className="H2">Free. Only the network charges.</h2></div>
        <div className="price">
          <div className="pc main">
            <span className="badge">Every page</span><div className="zero">0%</div><b>Noren&apos;s cut of your tips, written into the hub&apos;s public code</b>
            <ul><li><Check />Every block, every curtain</li><li><Check />Goals with automatic refunds</li><li><Check />Studio, share kit and alerts</li></ul>
            <Link className="btn b-shu" href="/make">Open my page</Link>
          </div>
          <div className="pc">
            <b>What gno.land charges</b><p>These go to the network, not to Noren.</p>
            <div className="cost">
              <span>Register a nym name</span><b>no fee</b>
              <span>Open your page with a new name (network fee + storage deposit, the name&apos;s included)</span><b>from ≈ 1.6 GNOT</b>
              <span>…or with a gno.land name you already have</span><b>from ≈ 1.3 GNOT</b>
              <span>A tip, a wall wish or a reaction (network fee)</span><b>up to ≈ 0.05 GNOT</b>
            </div>
            <p style={{ marginTop: 12 }}>A longer bio or more links add a little storage. Visitors pay the network fee for their own tips and wishes; a fan&apos;s first tip on a page also stores their supporter record, a one-time deposit of about 0.12 GNOT. These are upper estimates measured on the gno.land testnet, which runs mainnet&apos;s release and prices; the wallet charges only what is used.</p>
          </div>
        </div>
      </div></section>

      <section className="sec" id="l-faq" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b lang="ja">質問</b> questions</span><h2 className="H2">Good to know</h2></div>
        <div className="faq">
          {FAQ.map(([q, a], i) => (
            <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </div></section>

      <section className="cta">
        <span className="k"><b lang="ja">さあ</b> let&apos;s go</span>
        <h2 className="H2">Your street is waiting.</h2>
        <ClaimForm ink />
        <div className="cat"><Koban face="wink" /></div>
      </section>
    </main>
  );
}
