import Link from "next/link";
import { Suspense } from "react";

import { Koban } from "@/components/Koban";
import { ClaimForm, Gallery, GoalDemo, HeroScene, Petals, TryIt } from "@/components/landing/Islands";
import { LiveCounts } from "@/components/landing/LiveCounts";
import { Icon } from "@/components/Sprite";

const MARQUEE: [string, string][] = [
  ["No Noren account to tip", "かんたん"],
  ["0% Noren fees", "手数料ゼロ"],
  ["Yours, on chain", "ずっと"],
  ["Ema wall", "絵馬"],
  ["Fan seals", "応援"],
  ["No pop-ups", "らくらく"],
  ["Goals with refunds", "目標"],
  ["Free gno.land name", "名前"],
];

const BLOCKS: { icon: string; title: string; text: string; tag: string; off?: boolean }[] = [
  { icon: "link", title: "Links", text: "Shop, videos, socials. Reorder, remove, import from your old page.", tag: "on chain" },
  { icon: "lock", title: "Paid links", text: "A link that unlocks after a small GNOT payment.", tag: "on chain" },
  { icon: "matcha", title: "Tips", text: "Your own cute unit, a message, straight to your wallet.", tag: "on chain" },
  { icon: "seal", title: "応援 seals", text: "Every supporter wears your seal on their own page.", tag: "on chain" },
  { icon: "target", title: "Goals", text: "All-or-nothing with a deadline. Missed goals refund backers.", tag: "on chain" },
  { icon: "gift", title: "Wishlist", text: "Small goals that show exactly what support buys.", tag: "on chain" },
  { icon: "ema", title: "Ema wall", text: "Visitors hang wooden wishes. Pin your favourite, hide any.", tag: "on chain" },
  { icon: "sakura", title: "Reactions", text: "One tap of love, one per wallet.", tag: "on chain" },
  { icon: "key", title: "No pop-ups", text: "A session key limited to your page, no spending, with an expiry.", tag: "gno.land native" },
  { icon: "bell", title: "Alerts", text: "Telegram or Discord pings for tips and wishes.", tag: "optional helper", off: true },
  { icon: "card", title: "Share kit", text: "A QR for your stall, zine or stream.", tag: "optional helper", off: true },
  { icon: "lantern", title: "The street", text: "Get found in the page directory. Opt in anytime.", tag: "on chain" },
];

const FAQ: [string, string][] = [
  ["Do I need to code?", "No. You fill in a form, Noren writes your tiny home realm, and you approve it once in Adena."],
  ["Why is my name “nym-something123”?", "That is gno.land's own free naming rule: “nym-”, 5 to 13 letters, then 3 digits. Other names are given out by gno.land's GovDAO. You can also skip a name and use your wallet address."],
  ["What do fans need to tip me?", "No Noren account. They need the Adena wallet with a little GNOT. Noren links them to Adena if they don't have it yet."],
  ["Is anything private?", "No. Everything on a blockchain is public, so Noren never asks for emails or phone numbers. Wishes and messages are public too."],
  ["What if Noren goes away?", "Your page keeps working. It lives in your namespace on gno.land, and gno.land shows it on your profile without our servers."],
  ["What if a goal isn't reached?", "After the deadline, every backer can take their pledge back. The rule is part of the realm's public code."],
];

function Check({ bad = false }: { bad?: boolean }) {
  return <Icon name={bad ? "x" : "check"} style={{ color: bad ? "#9b2a22" : "var(--ok)" }} />;
}

export default function Home() {
  return (
    <main className="view on">
      <header className="hero">
        <div className="tate" aria-hidden="true">いらっしゃいませ</div>
        <Petals />
        <div className="in">
          <div>
            <span className="k"><b>暖簾</b> noren</span>
            <h1 className="H1">Hang your noren.<em>Your gno.land page, with tips and goals.</em></h1>
            <p className="P">One lovely page for your links, tips, goals and guestbook. It fills your official gno.land profile, lives in your own corner of the chain, and nobody can shut it down or take a cut.</p>
            <ClaimForm />
            <p className="hint">gno.land names look like <b>nym-hanamori001</b>: free to register, one signature.</p>
            <div className="ticks">
              <span><Icon name="sakura" />0% Noren fees</span>
              <span><Icon name="lantern" />2 minutes to open</span>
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

      <Suspense fallback={null}>
        <LiveCounts />
      </Suspense>

      <section className="sec" id="l-templates"><div className="in">
        <div className="head"><span className="k"><b>暖簾</b> curtains</span><h2 className="H2">Five curtains. One of them is you.</h2><p className="P">Each template is a full page. Pick one, swap in your name and links, and you&apos;re open.</p></div>
        <Gallery />
      </div></section>

      <section className="band b-sakura" id="l-tips"><div className="in">
        <div>
          <span className="k"><b>投げ銭</b> tips</span>
          <h2 className="H2">Fans buy you a matcha. They get your seal.</h2>
          <p className="P">Pick what fans buy you: matcha, onigiri, dango, ramen or coffee. GNOT goes from their Adena wallet straight to yours, and every supporter gets your vermilion 応援 seal on their own page.</p>
          <Link className="btn b-ink" href="/nym-noren001">See a live page</Link>
        </div>
        <div className="vis" aria-hidden="true">
          <div className="card" style={{ left: "2%", top: "6%", width: "62%", transform: "rotate(-3deg)", textAlign: "center" }}>
            <h4>Buy Hana a matcha</h4>
            <div style={{ display: "flex", justifyContent: "center", gap: 8, margin: "6px 0 10px" }}>
              <span className="chip"><Icon name="matcha" />×1</span><span className="chip on"><Icon name="matcha" />×3</span><span className="chip"><Icon name="matcha" />×5</span>
            </div>
            <div style={{ display: "grid", placeItems: "center" }}><div className="stamp" style={{ width: 88, height: 88, fontSize: ".72rem" }}><div><b style={{ fontSize: "1.8rem" }}>応援</b>Fan #24</div></div></div>
          </div>
          <div className="card" style={{ right: "2%", bottom: "4%", width: "56%", transform: "rotate(3deg)" }}>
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
          <span className="k"><b>目標</b> goals</span>
          <h2 className="H2">Raise for a dream. Refunds are automatic.</h2>
          <p className="P">Set a goal and a deadline, and list what each wish buys. Pledges wait safely in the realm. Hit the goal and it&apos;s yours; miss it and every backer can take their GNOT back, enforced by public code instead of a promise.</p>
          <Link className="btn b-ink" href="/make">Set a goal</Link>
        </div>
        <div className="vis" style={{ minHeight: 360 }} aria-hidden="true">
          <GoalDemo raised={62} target={100} backers={23} days={12} />
          <div className="tagp" style={{ right: "4%", bottom: "12%" }}><Icon name="check" />Missed? Everyone can claim a refund</div>
        </div>
      </div></section>

      <section className="sec" id="l-blocks"><div className="in">
        <div className="head"><span className="k"><b>部品</b> blocks</span><h2 className="H2">Every block your page needs</h2><p className="P">Switch blocks on or off anytime. The ones marked &ldquo;on chain&rdquo; are enforced by gno.land itself, not by our servers.</p></div>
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
        <div className="head"><span className="k"><b>使い方</b> how it works</span><h2 className="H2">Open in three steps</h2></div>
        <div className="steps">
          <div className="st"><div className="n">1 <small>一</small></div><b>Claim your name</b><p>Pick a free gno.land name like nym-hanamori001, or just use your address. Connect Adena.</p></div>
          <div className="st"><div className="n">2 <small>二</small></div><b>Dress your curtain</b><p>Colours, photo, links, a goal. The preview updates as you type.</p></div>
          <div className="st"><div className="n">3 <small>三</small></div><b>Open your page</b><p>One signature and about 1.3 GNOT of network fee and storage deposit with a new name (about 1.05 with a name you already have). Live in about a minute.</p></div>
        </div>
        <TryIt />
      </div></section>

      <section className="sec" id="l-gno" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b>仕組み</b> why it stays yours</span><h2 className="H2">Your page lives in your corner of the chain</h2><p className="P">Three public pieces. Nothing important sits on a Noren server.</p></div>
        <div className="flow">
          <div className="node"><span className="ic"><Icon name="wallet" className="ib" /></span><b>Your wallet</b><code>Adena</code><p>You sign once. A session key can handle edits, limited to your page with no spending.</p></div>
          <div className="arrow" aria-hidden="true"><Icon name="arrow" style={{ width: 28, height: 28 }} /></div>
          <div className="node" style={{ background: "#fff5f7" }}><span className="ic"><Icon name="home" className="ib" /></span><b>Your home realm</b><code>r/nym-you001/home</code><p>A tiny realm in your own namespace holding your profile. Only you can change it.</p></div>
          <div className="arrow" aria-hidden="true"><Icon name="arrow" style={{ width: 28, height: 28 }} /></div>
          <div className="node"><span className="ic"><Icon name="lantern" className="ib" /></span><b>Your official page</b><code>gno.land/u/nym-you001</code><p>gno.land shows your home realm on your profile. Same address forever.</p></div>
        </div>
        <div className="hub">
          <Koban style={{ width: 84, display: "block", flex: "none" }} />
          <div><b>The Noren hub realm</b><p>Tips, seals, goal escrow and the ema wall go through one shared, audited realm. It forwards tips straight to you, accepts payments only from a person signing directly (<code>IsUserCall</code>), cleans every message before showing it, and is tested with <code>gno test</code> and the official audit harness before each release.</p></div>
        </div>
        <div className="story">
          <Koban face="worried" style={{ width: 80, display: "block", flex: "none" }} />
          <div><b>It already happened to another link page.</b><p>Bento.me was loved. Linktree bought it, gave users 57 days&apos; notice, and closed it on 13 Feb 2026. Profiles were deleted, and every bento.me link, printed QR codes included, now opens Linktree&apos;s homepage. A noren lives in your own realm, so that can&apos;t happen to yours.</p></div>
        </div>
        <div className="two">
          <div className="lim bad"><h3>Rented link page</h3><ul><li><Check bad />The platform owns your page</li><li><Check bad />Can be bought and closed</li><li><Check bad />Fees can change anytime</li><li><Check bad />Refunds depend on trust</li></ul></div>
          <div className="lim good"><h3>Your noren</h3><ul><li><Check />Lives in your own namespace</li><li><Check />Only you can change it</li><li><Check />0% Noren fee, in public code</li><li><Check />Refunds enforced by the realm</li></ul></div>
        </div>
      </div></section>

      <section className="sec" id="l-pricing" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b>料金</b> pricing</span><h2 className="H2">Free. Only the network charges.</h2></div>
        <div className="price">
          <div className="pc main">
            <span className="badge">Every page</span><div className="zero">0%</div><b>Noren&apos;s cut of your tips, forever</b>
            <ul><li><Check />Every block, every curtain</li><li><Check />Goals with automatic refunds</li><li><Check />Studio, share kit and alerts</li></ul>
            <Link className="btn b-shu" href="/make">Open my page</Link>
          </div>
          <div className="pc">
            <b>What gno.land charges</b><p>These go to the network, not to Noren. Measured on the gno.land testnet.</p>
            <div className="cost">
              <span>Register a nym name</span><b>free</b>
              <span>Open your page with a new name (network fee + storage deposit)</span><b>≈ 1.3 GNOT</b>
              <span>…or with a gno.land name you already have</span><b>≈ 1.05 GNOT</b>
              <span>A tip, wish or reaction (network fee)</span><b>≈ 0.02 GNOT</b>
            </div>
            <p style={{ marginTop: 12 }}>Visitors pay the small network fee for their own tips and wishes. A fan&apos;s first tip on a page also stores their supporter record, a deposit of about 0.1 GNOT. Measured on the gno.land testnet.</p>
          </div>
        </div>
      </div></section>

      <section className="sec" id="l-faq" style={{ paddingTop: 20 }}><div className="in">
        <div className="head"><span className="k"><b>質問</b> questions</span><h2 className="H2">Good to know</h2></div>
        <div className="faq">
          {FAQ.map(([q, a], i) => (
            <details key={q} open={i === 0}><summary>{q}</summary><p>{a}</p></details>
          ))}
        </div>
      </div></section>

      <section className="cta">
        <span className="k"><b>さあ</b> let&apos;s go</span>
        <h2 className="H2">Your street is waiting.</h2>
        <ClaimForm ink />
        <div className="cat"><Koban face="wink" /></div>
      </section>
    </main>
  );
}
