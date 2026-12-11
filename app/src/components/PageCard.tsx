"use client";

// One Noren page as fans see it, drawn from chain data: the home realm's
// fields and the hub's view. It is purely presentational; the container passes
// the actions (tip, unlock, react, hang a wish) so the same card serves the
// live page, the editor preview and the landing gallery.

import { Fragment } from "react";

import { avatarSrc, decodeLinks, gnot, groupLinks, REACTIONS, unit as unitOf, type Link } from "@/lib/gno";
import { decodeHidden } from "@/lib/blocks";
import { checkSocial, decodeSocials, layoutOf, socialKind, type LayoutKey } from "@/lib/social";
import { aboutBlocks, callName, md } from "@/lib/text";
import type { Seal } from "@/lib/chain";
import type { Ema, HubPage } from "@/lib/views";

import { Koban } from "./Koban";
import { Icon } from "./Sprite";

export type PageCardData = {
  name: string;
  bio: string;
  avatar: string;
  theme: string;
  links: string;
  /** Social links (noren/v1 encoding); older pages have none. */
  social?: string;
  /** A layout key (noren/v1); "" or missing is the default, stack. */
  layout?: string;
  /** Hub blocks the page hides (ADR-34), comma-separated. */
  hidden?: string;
  address: string;
  handle: string; // what follows /u/ on gno.land
  hub: HubPage | null;
  ema: Ema[];
  /** gno.land names of the wallets shown on the page, by address. */
  names?: Record<string, string>;
  /** Pages this wallet has supported: the 応援 seals it wears. */
  seals?: Seal[];
  /** Block height now, to show deadlines. */
  height: number;
  blockSeconds: number;
};

export type PageCardActions = {
  onTip?: () => void;
  onPledge?: () => void;
  onRefund?: (goalId: number) => void;
  onUnlock?: (id: string) => void;
  onOpenPaid?: (id: string) => void;
  onReact?: (kind: string) => void;
  /** Resolves true when the wish went on the wall, so the box can clear. */
  onHang?: (text: string) => Promise<boolean>;
  /** The owner's moderation, shown only on their own page. */
  onPin?: (id: number) => void;
  onHide?: (id: number) => void;
  /** The owner's choice of who can hang wishes. */
  onEmaWall?: (supportersOnly: boolean) => void;
  /** An action in flight, e.g. "react:sakura" or "hide:4", to disable its button. */
  busy?: string | null;
  unlocked?: Set<string>;
  /** Paid links this Noren site cannot deliver yet (its server holds no address for them). */
  unavailable?: Set<string>;
  reacted?: Set<string>;
};

/** How a wallet is shown: its gno.land name, or a shortened address. */
function who(addr: string, names?: Record<string, string>): string {
  const name = names?.[addr];
  return name ? `@${name}` : `${addr.slice(0, 8)}…${addr.slice(-4)}`;
}

/** The short label inside a seal: nym-hanamori001 becomes hanamori. */
function sealLabel(handle: string): string {
  if (handle.startsWith("g1")) return `${handle.slice(2, 7)}…`;
  const core = handle.replace(/^nym-/, "").replace(/\d{3}$/, "");
  return core.length > 9 ? `${core.slice(0, 8)}…` : core;
}

/** "1 backer", "3 backers". */
function count(n: number, noun: string): string {
  return `${n.toLocaleString("en")} ${noun}${n === 1 ? "" : "s"}`;
}

function initial(name: string) {
  return [...name.trim()][0]?.toUpperCase() ?? "?";
}

function timeLeft(deadline: number, height: number, blockSeconds: number): string {
  const blocks = deadline - height;
  if (blocks <= 0) return "ended";
  const days = (blocks * blockSeconds) / 86_400;
  if (days >= 1.5) return `${Math.round(days)} days left`;
  const hours = (blocks * blockSeconds) / 3600;
  return hours >= 1.5 ? `${Math.round(hours)} hours left` : "less than an hour left";
}

const HUES = ["#cc3c30", "#4a6fa8", "#5f8a4a", "#c9962a", "#7a5bc4"];

function Hanko({ seed }: { seed: string }) {
  const c = HUES[[...seed].reduce((a, ch) => a + ch.charCodeAt(0), 0) % HUES.length];
  return <span className="hanko" style={{ background: c }}>{initial(seed.replace(/^nym-|^g1/, ""))}</span>;
}

/** The goal's state in a few words, for the line under its bar. */
function goalState(goal: NonNullable<HubPage["goal"]>, height: number, blockSeconds: number): string {
  switch (goal.status) {
    case "succeeded":
      return goal.deadline > height ? `Reached! ${timeLeft(goal.deadline, height, blockSeconds)} for more` : "Reached!";
    case "withdrawn":
      return "Funded and paid out";
    case "failed":
    case "cancelled":
    case "unclaimed": {
      const what = goal.status === "failed" ? "Missed" : goal.status === "unclaimed" ? "Never withdrawn" : "Cancelled";
      // Say "take back" only while pledges are still held.
      if (goal.raisedUgnot > goal.refundedUgnot) return `${what}: backers can take pledges back`;
      return goal.raisedUgnot > 0 ? `${what}: every pledge was taken back` : `${what} before any pledges`;
    }
    default:
      return timeLeft(goal.deadline, height, blockSeconds);
  }
}

export function PageCard({ data, actions = {}, live = false }: { data: PageCardData; actions?: PageCardActions; live?: boolean }) {
  const hub = data.hub;
  // On its own page the card is the page, so its name is the h1; as a preview
  // inside another page it sits one level below that page's heading.
  const NameTag = live ? "h1" : "h2";
  const BoxTag = live ? "h2" : "h3";
  const GroupTag = live ? "h2" : "h4";
  const u = unitOf(hub?.unit ?? "matcha");
  // The page's whole name, or "them" when it is an address or too long for a button.
  const first = callName(data.name);
  const layout = layoutOf(data.layout ?? "");
  const hidden = new Set<string>(decodeHidden(data.hidden ?? ""));
  const groups = groupLinks(decodeLinks(data.links).filter((l) => /^https?:\/\//i.test(l.url)));
  const socials = decodeSocials(data.social ?? "").filter((s) => checkSocial(s) === null);
  const goal = hub?.goal ?? null;
  const pct = goal ? Math.min(100, Math.round((goal.raisedUgnot / goal.targetUgnot) * 100)) : 0;
  // Visitors never see hidden wishes; the owner sees them dimmed, to unhide.
  const moderating = !!actions.onHide;
  const wall = data.ema.filter((e) => moderating || !e.hidden);

  return (
    <div className="pg" data-p={data.theme || "sakura"} data-layout={layout}>
      <div className="cv">
        <span className="rod" />
        <div className="mn"><b /><b /><b className="cr" /><b /><b /></div>
      </div>
      <div className="av">
        {avatarSrc(data.avatar) ? (
          // The name follows as the heading, so the photo adds nothing for a screen reader.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarSrc(data.avatar)} alt="" width={96} height={96} decoding="async" />
        ) : (
          <Koban track={live} />
        )}
      </div>
      <NameTag className="pname">{data.name}</NameTag>
      <div className="hd">gno.land/u/{data.handle}</div>
      {data.bio && <p className="bio">{data.bio}</p>}
      {socials.length > 0 && (
        <div className="socials">
          {socials.map((s, i) => {
            const k = socialKind(s.kind)!;
            return (
              <a key={`${s.kind}-${i}`} className="soc" href={s.url} target="_blank" rel="noopener noreferrer nofollow ugc" aria-label={k.name} title={k.name}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path fill={k.color} d={k.path} /></svg>
              </a>
            );
          })}
        </div>
      )}
      <div className="chips2">
        {hub && hub.openedAt > 0 && data.height > hub.openedAt && <span className="chip" title={`Opened at block ${hub.openedAt.toLocaleString("en")}`}><Icon name="lantern" /> open for {aboutBlocks(data.height - hub.openedAt, data.blockSeconds)}</span>}
        {hub && hub.supporters > 0 && <span className="chip"><Icon name="people" /> {count(hub.supporters, "supporter")}</span>}
      </div>
      <div className="pgb">
        {hub ? (
          <>
            <button className="tip" type="button" onClick={actions.onTip} disabled={!actions.onTip}>
              <Icon name={u.key} /> Buy {first} a {u.name}
            </button>
            <div className="tipnote">1 {u.name} = {gnot(hub.priceUgnot)} GNOT · paid with the Adena wallet · 0% Noren fee</div>
          </>
        ) : (
          <div className="tipnote">Tips open once this page is opened on the Noren hub.</div>
        )}

        {groups.length > 0 && (
          <div className={`lk lk-${layout}`}>
            {groups.map((g) => (
              <Fragment key={g.name || "_top"}>
                {g.name && <GroupTag className="lgrp">{g.name}</GroupTag>}
                <div className="lkrows">{g.links.map((l, i) => <LinkRow key={`${l.label}-${i}`} link={l} layout={layout} delay={i * 60} />)}</div>
              </Fragment>
            ))}
          </div>
        )}

        {hub?.paidLinks.map((l) => {
          const open = actions.unlocked?.has(l.id);
          const off = !open && actions.unavailable?.has(l.id);
          return (
            <button key={l.id} className={`row${off ? " off" : ""}`} type="button" onClick={() => (open ? actions.onOpenPaid?.(l.id) : actions.onUnlock?.(l.id))}>
              <span className="tl"><Icon name={open ? "unlock" : "lock"} /></span>
              <span className="t">{md(l.label)}</span>
              {open ? <span className="tag ok">unlocked</span> : off ? <span className="tag">not available yet</span> : <span className="tag"><Icon name="lock" />{gnot(l.priceUgnot)} GNOT</span>}
            </button>
          );
        })}

        {goal && !hidden.has("goal") && (
          <div className="box">
            <BoxTag className="bh">{md(goal.title)} {goal.status === "open" && <span>all-or-nothing · refunded if missed</span>}</BoxTag>
            <span className="bar"><i style={{ width: `${pct}%` }} /></span>
            <small>
              <span><b>{gnot(goal.raisedUgnot)}</b> / {gnot(goal.targetUgnot)} GNOT</span>
              <span className={`gst ${goal.status}`}>{goalState(goal, data.height, data.blockSeconds)}</span>
            </small>
            <small style={{ marginTop: 4 }}>
              <span>{count(goal.backers, "backer")}</span>
              <span>largest pledge {gnot(goal.largestUgnot)} GNOT</span>
            </small>
            {(goal.status === "open" || goal.status === "succeeded") && goal.deadline > data.height && actions.onPledge && (
              <button className="go alt" type="button" style={{ marginTop: 10, padding: 9, fontSize: 14 }} onClick={actions.onPledge}>
                <Icon name="target" /> Back this goal
              </button>
            )}
            {(goal.status === "failed" || goal.status === "cancelled" || goal.status === "unclaimed") && goal.raisedUgnot > goal.refundedUgnot && actions.onRefund && (
              <button className="go alt" type="button" style={{ marginTop: 10, padding: 9, fontSize: 14 }} onClick={() => actions.onRefund?.(goal.id)}>
                This goal closed. Backers: take your pledge back
              </button>
            )}
          </div>
        )}

        {/* Earlier goals whose backers have not taken their pledges back yet (hub/v5). */}
        {hub && !hidden.has("goal") && hub.settling.map((g) => (
          <div className="box" key={`settling-${g.id}`}>
            <BoxTag className="bh">{md(g.title)} <span>earlier goal</span></BoxTag>
            <span className="bar"><i style={{ width: `${Math.min(100, Math.round((g.raisedUgnot / Math.max(1, g.targetUgnot)) * 100))}%` }} /></span>
            <small>
              <span><b>{gnot(g.raisedUgnot)}</b> / {gnot(g.targetUgnot)} GNOT</span>
              <span className={`gst ${g.status}`}>{goalState(g, data.height, data.blockSeconds)}</span>
            </small>
            {actions.onRefund && (
              <button className="go alt" type="button" style={{ marginTop: 10, padding: 9, fontSize: 14 }} onClick={() => actions.onRefund?.(g.id)}>
                Backed this one? Take your pledge back
              </button>
            )}
          </div>
        ))}

        {hub && hub.wishes.length > 0 && !hidden.has("wish") && (
          <div className="box">
            <BoxTag className="bh">Wishlist <span>what tips go toward, top first</span></BoxTag>
            {hub.wishes.map((w, i) => (
              <div className="wish" key={`${w.name}-${i}`}>
                <span className="we"><Icon name={w.icon} /></span>
                <span className="wn"><b>{md(w.name)}</b><span className="bar"><i style={{ width: `${Math.min(100, Math.round((w.coveredUgnot / w.costUgnot) * 100))}%` }} /></span></span>
                <span className="wv">{gnot(w.coveredUgnot)} / {gnot(w.costUgnot)} GNOT</span>
              </div>
            ))}
          </div>
        )}

        {hub && !hidden.has("supporters") && (
          <div className="box">
            <BoxTag className="bh">Recent support <span>{count(hub.supporters, "supporter")} so far</span></BoxTag>
            <div className="sups">
              {hub.recent.length === 0 && hub.supporters === 0 && <small style={{ display: "block", color: "var(--ink3)" }}>Be the first to buy {first} a {u.name}.</small>}
              {hub.recent.length === 0 && hub.supporters > 0 && <small style={{ display: "block", color: "var(--ink3)" }}>New support shows here as it arrives.</small>}
              {hub.recent.slice(0, 5).map((r, i) => (
                <div className="sup" key={`${r.fan}-${r.height}-${i}`}>
                  <Hanko seed={data.names?.[r.fan] ?? r.fan} />
                  <span className="st">
                    <b>{who(r.fan, data.names)}</b> {r.kind === "pledge" ? "pledged" : r.kind === "unlock" ? "unlocked a link" : "tipped"} {gnot(r.ugnot)} GNOT
                    {r.message && <small>“{md(r.message)}”</small>}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {hub && !hidden.has("reacts") && (
          <div className="reacts">
            {REACTIONS.map((r, i) => (
              <button
                key={r.key}
                type="button"
                className={actions.reacted?.has(r.key) ? "me" : ""}
                aria-pressed={actions.reacted?.has(r.key) ?? false}
                aria-label={`React with ${r.key}, ${hub.reactions[i] ?? 0} so far`}
                disabled={!!actions.busy}
                onClick={() => actions.onReact?.(r.key)}
              >
                <Icon name={r.key === "matcha" ? "matcha" : r.key} />
                <span>{hub.reactions[i] ?? 0}</span>
              </button>
            ))}
          </div>
        )}

        {hub && !hidden.has("ema") && (
          <div className="box">
            <BoxTag className="bh">Ema wall <span><span lang="ja">絵馬</span> · leave a short public wish</span></BoxTag>
            {actions.onEmaWall ? (
              <label className="alt wallset">
                <input type="checkbox" checked={hub.emaSupportersOnly} disabled={!!actions.busy} onChange={(e) => actions.onEmaWall?.(e.target.checked)} />
                {" "}Only my supporters can hang wishes
              </label>
            ) : (
              hub.emaSupportersOnly && <small className="wallnote">Only {first}&apos;s supporters can hang wishes here.</small>
            )}
            {actions.onHang && <HangForm first={first} busy={actions.busy === "hang"} onHang={actions.onHang} />}
            <div className="emas">
              {wall.length === 0 && <small style={{ color: "var(--ink3)" }}>No wishes yet.</small>}
              {wall.map((e) => (
                <div key={`${e.id}-${e.pinned}`} className={`ema${e.pinned ? " pin" : ""}${e.hidden ? " hid" : ""}`}>
                  {e.pinned && <span className="pinb">★ pinned</span>}
                  <b>{who(e.fan, data.names)}</b>
                  {md(e.text)}
                  {moderating && (
                    <span className="emaops">
                      <button type="button" disabled={!!actions.busy} onClick={() => actions.onPin?.(e.id)}>{e.pinned ? "Unpin" : "Pin"}</button>
                      <button type="button" disabled={!!actions.busy} onClick={() => actions.onHide?.(e.id)}>{e.hidden ? "Show" : "Hide"}</button>
                      {e.hidden && <small className="hidb">hidden from visitors</small>}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {data.seals && data.seals.length > 0 && !hidden.has("seals") && (
          <div className="box">
            <BoxTag className="bh">Supporter seals <span><span lang="ja">応援</span> · pages {first === "them" ? "this wallet" : first} supports</span></BoxTag>
            <div className="stamps">
              {data.seals.map((seal) => (
                <a key={seal.address} className="stamp" href={`/${seal.handle}`} title={`Supports ${seal.handle}`}>
                  <div><b lang="ja" aria-hidden="true">応援</b>{sealLabel(seal.handle)}</div>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="pgf">
        Lives at <code>gno.land/u/{data.handle}</code>
        <br />its own realm · Noren can&apos;t take it down
      </div>
    </div>
  );
}

function HangForm({ first, busy, onHang }: { first: string; busy: boolean; onHang: (text: string) => Promise<boolean> }) {
  return (
    <form
      className="sign"
      onSubmit={async (e) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem("wish") as HTMLInputElement;
        if (await onHang(input.value)) input.value = "";
      }}
    >
      <input name="wish" maxLength={120} placeholder={`Hang a wish for ${first}…`} aria-label="Wish for the ema wall" disabled={busy} />
      <button type="submit" disabled={busy}>{busy ? "…" : "Hang"}</button>
    </form>
  );
}

/** One link, drawn the way its layout asks (noren/v1 layout.gno). */
function LinkRow({ link, layout, delay }: { link: Link; layout: LayoutKey; delay: number }) {
  if (layout === "minimal") {
    return <a className="lmin" href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc">{link.label}</a>;
  }
  if (layout === "cards") {
    return (
      <a className="row lcard" style={{ animationDelay: `${delay}ms` }} href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc">
        <span className="t">{link.label}</span>
        <span className="open">Open <Icon name="link" /></span>
      </a>
    );
  }
  return (
    <a className="row" style={{ animationDelay: `${delay}ms` }} href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc">
      <span className="tl"><Icon name="link" /></span>
      <span className="t">{link.label}</span>
    </a>
  );
}
