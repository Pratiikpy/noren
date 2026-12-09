"use client";

// One Noren page as fans see it, drawn from chain data: the home realm's
// fields and the hub's view. It is purely presentational; the container passes
// the actions (tip, unlock, react, hang a wish) so the same card serves the
// live page, the editor preview and the landing gallery.

import { avatarSrc, decodeLinks, gnot, REACTIONS, unit as unitOf } from "@/lib/gno";
import { md } from "@/lib/text";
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
      return "Missed: backers can take pledges back";
    case "cancelled":
      return "Cancelled: backers can take pledges back";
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
  const u = unitOf(hub?.unit ?? "matcha");
  const firstWord = data.name.split(" ")[0] || data.name;
  // An address or a long single word does not fit in a sentence or a button.
  const first = firstWord.length > 16 ? "them" : firstWord;
  const links = decodeLinks(data.links);
  const goal = hub?.goal ?? null;
  const pct = goal ? Math.min(100, Math.round((goal.raisedUgnot / goal.targetUgnot) * 100)) : 0;
  // Visitors never see hidden wishes; the owner sees them dimmed, to unhide.
  const moderating = !!actions.onHide;
  const wall = data.ema.filter((e) => moderating || !e.hidden);

  return (
    <div className="pg" data-p={data.theme || "sakura"}>
      <div className="cv">
        <span className="rod" />
        <div className="mn"><b /><b /><b className="cr" /><b /><b /></div>
      </div>
      <div className="av">
        {avatarSrc(data.avatar) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarSrc(data.avatar)} alt={data.name} />
        ) : (
          <Koban track={live} />
        )}
      </div>
      <NameTag className="pname">{data.name}</NameTag>
      <div className="hd">gno.land/u/{data.handle}</div>
      {data.bio && <p className="bio">{data.bio}</p>}
      <div className="chips2">
        {hub && hub.openedAt > 0 && <span className="chip"><Icon name="lantern" /> open since block {hub.openedAt.toLocaleString("en")}</span>}
        {hub && hub.supporters > 0 && <span className="chip"><Icon name="people" /> {count(hub.supporters, "supporter")}</span>}
      </div>
      <div className="pgb">
        {hub ? (
          <>
            <button className="tip" type="button" onClick={actions.onTip} disabled={!actions.onTip}>
              <Icon name={u.key} /> Buy {first} a {u.name}
            </button>
            <div className="tipnote">1 {u.name} = {gnot(hub.priceUgnot)} GNOT · Adena wallet · 0% Noren fee</div>
          </>
        ) : (
          <div className="tipnote">Tips open once this page is opened on the Noren hub.</div>
        )}

        {links.filter((l) => /^https?:\/\//i.test(l.url)).map((l, i) => (
          <a key={`${l.label}-${i}`} className="row" style={{ animationDelay: `${i * 60}ms` }} href={l.url} target="_blank" rel="noopener noreferrer nofollow ugc">
            <span className="tl"><Icon name="link" /></span>
            <span className="t">{l.label}</span>
          </a>
        ))}

        {hub?.paidLinks.map((l) => {
          const open = actions.unlocked?.has(l.id);
          return (
            <button key={l.id} className="row" type="button" onClick={() => (open ? actions.onOpenPaid?.(l.id) : actions.onUnlock?.(l.id))}>
              <span className="tl"><Icon name={open ? "unlock" : "lock"} /></span>
              <span className="t">{md(l.label)}</span>
              {open ? <span className="tag ok">unlocked</span> : <span className="tag"><Icon name="lock" />{gnot(l.priceUgnot)} GNOT</span>}
            </button>
          );
        })}

        {goal && (
          <div className="box">
            <BoxTag className="bh">{md(goal.title)} <span>all-or-nothing</span></BoxTag>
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
            {(goal.status === "failed" || goal.status === "cancelled") && goal.raisedUgnot > goal.refundedUgnot && actions.onRefund && (
              <button className="go alt" type="button" style={{ marginTop: 10, padding: 9, fontSize: 14 }} onClick={() => actions.onRefund?.(goal.id)}>
                This goal closed. Backers: take your pledge back
              </button>
            )}
          </div>
        )}

        {hub && hub.wishes.length > 0 && (
          <div className="box">
            <BoxTag className="bh">Wishlist <span>what your {u.name} buys</span></BoxTag>
            {hub.wishes.map((w, i) => (
              <div className="wish" key={`${w.name}-${i}`}>
                <span className="we"><Icon name={w.icon} /></span>
                <span className="wn"><b>{md(w.name)}</b><span className="bar"><i style={{ width: `${Math.min(100, Math.round((w.coveredUgnot / w.costUgnot) * 100))}%` }} /></span></span>
                <span className="wv">{gnot(w.coveredUgnot)} / {gnot(w.costUgnot)} GNOT</span>
              </div>
            ))}
          </div>
        )}

        {hub && (
          <div className="box">
            <BoxTag className="bh">Recent supporters <span>{hub.supporters === 1 ? "1 person" : `${hub.supporters} people`}</span></BoxTag>
            <div className="sups">
              {hub.recent.length === 0 && <small style={{ display: "block", color: "var(--ink3)" }}>Be the first to buy {first} a {u.name}.</small>}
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

        {hub && (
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

        {hub && (
          <div className="box">
            <BoxTag className="bh">Ema wall <span>絵馬 · wishes</span></BoxTag>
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
        {data.seals && data.seals.length > 0 && (
          <div className="box">
            <BoxTag className="bh">応援 seals <span>pages {data.name.split(" ")[0]} supports</span></BoxTag>
            <div className="stamps">
              {data.seals.map((seal) => (
                <a key={seal.address} className="stamp" href={`/${seal.handle}`} title={`Supports ${seal.handle}`}>
                  <div><b>応援</b>{sealLabel(seal.handle)}</div>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="pgf">
        Lives at <code>gno.land/u/{data.handle}</code>
        <br />its own realm · can&apos;t be shut down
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
