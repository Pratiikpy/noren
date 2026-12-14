"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { carriedBytes, carriedSupporters, carryFrom, carryStorageBytes, type Carry } from "@/lib/carry";
import { send } from "@/lib/adena";
import { forgetName, getEmaAt, getHomeSource, getHubCard, getPreviousHubPages, isNameTaken, nameOf, registerPriceUgnot, resolvePage } from "@/lib/chain";
import { config, isTestnet, webPath } from "@/lib/config";
import { checkLine, checkUrl, decodeLinks, encodeLinks, gnot, LIMITS, parseGnot, shortAddress, THEMES, UNITS, withScheme, type Link } from "@/lib/gno";
import { BLOCKS, decodeHidden, INTENTS, LINKS_ONLY, type BlockKey } from "@/lib/blocks";
import { checkSocial, decodeSocials, encodeSocials, guessKind, layoutOf, LAYOUTS, SOCIAL_KINDS, socialKind } from "@/lib/social";
import { depositUgnot, feeUgnot, storage, worstDepositUgnot } from "@/lib/costs";
import { homePath, isCurrentTemplate } from "@/lib/home-source";
import type { HomeContent } from "@/lib/home-source";
import { cardDiffers, claimMessages, setCard } from "@/lib/tx";
import { md } from "@/lib/text";
import { onMobile } from "@/lib/device";
import { useWallet } from "@/lib/use-wallet";
import type { HubPage } from "@/lib/views";

import { Koban } from "../Koban";
import { SendToComputer } from "../SendToComputer";
import { PageCard } from "../PageCard";
import { GetReady } from "../pay/Sheet";
import { Icon } from "../Sprite";
import { burstFrom, toast } from "../Toast";

import { draftLink, readDraftLink, withoutDraft } from "./draft-link";
import { clearDraft, loadDraft, saveDraft, type SavedDraft } from "./draft-store";
import { checklist, EXAMPLE_DRAFT, nymName, parseBulk, toContent, toSettings, validate, type Draft } from "./draft";
import { GoalPanel } from "./GoalPanel";
import { PaidLinkPanel } from "./PaidLinkPanel";
import { QuickEdits } from "./QuickEdits";
import { WishPanel } from "./WishPanel";
import { PublishDialog, type PublishPlan } from "./PublishDialog";

const EMPTY: Draft = { ...EXAMPLE_DRAFT, name: "", bio: "", links: [], thanks: "", nymStem: "" };
// The editor sections a first-time owner works through.
type Step = "name" | "look" | "about" | "tips" | "links";

/** The wallet's page as found on chain. home says whether its home realm is
 *  missing, built from the current template, or from an older one. */
/** fields: the home page as published, to tell what a publish changes. */
type Existing = { name: string; homePath: string; hub: HubPage | null; home: "none" | "current" | "outdated"; fields: HomeContent | null } | null;

/** The text a page stores (its content) and the part its hub card repeats. */
export function contentText(c: HomeContent): { all: string; card: string } {
  return { all: Object.values(c).join(""), card: c.name + c.bio + c.avatar + c.theme + c.social };
}

/** The most opening this page can cost: fee plus storage for this very content, from measured budgets. */
function claimCostUgnot(registersName: boolean, content: HomeContent): number {
  const sample = claimMessages({
    owner: "g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey",
    namespace: "nym-sample001",
    register: registersName,
    content,
    settings: { unit: "matcha", priceUgnot: 1_000_000, thanks: "", listed: true },
  });
  const t = contentText(content);
  return feeUgnot(sample) + worstDepositUgnot(storage.claim(registersName, t.all, t.card));
}

/** The most moving this page onto the current template can cost. */
function upgradeCostUgnot(content: HomeContent): number {
  const t = contentText(content);
  return claimCostUgnot(false, content) - worstDepositUgnot(storage.claim(false, t.all, t.card)) + worstDepositUgnot(storage.upgrade(t.all, t.card));
}

/** What the landing page hands the editor: a name stem and a curtain. */
export type EditorStart = { nymStem?: string; theme?: string };

/**
 * The editor for whichever Adena account is connected. Switching accounts in
 * Adena remounts it, so nothing from the previous account's page (its draft,
 * name or quick-edit state) carries over to the next one. Only the account
 * counts: while no account is connected (Adena still being looked for, not
 * installed, or locked) the editor stays mounted, so a visitor's typing
 * survives the wallet check finishing.
 */
export function Editor({ start = {} }: { start?: EditorStart }) {
  const { state } = useWallet();
  const who = state.status === "connected" ? state.account.address : "";
  return <PageEditor key={who} start={start} />;
}

function PageEditor({ start }: { start: EditorStart }) {
  const { state: wallet, connect } = useWallet();
  // Bumped after an on-chain change (a goal started, cancelled or withdrawn)
  // so the page is read from the chain again.
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState<Draft>(() => ({
    ...EMPTY,
    nymStem: /^[a-z]{1,13}$/.test(start.nymStem ?? "") ? start.nymStem! : "",
    theme: THEMES.find((t) => t.key === start.theme)?.key ?? EMPTY.theme,
  }));
  const [touched, setTouched] = useState<Set<Step>>(new Set());
  const [existing, setExisting] = useState<Existing>(null);
  const [ownedName, setOwnedName] = useState("");
  const [otherHome, setOtherHome] = useState(false);
  const [nameCheck, setNameCheck] = useState<{ name: string; state: "free" | "taken" | "error" } | null>(null);
  /** What r/sys/namereg charges for a name (null until read; free today). */
  const [namePrice, setNamePrice] = useState<number | null>(null);
  useEffect(() => {
    let gone = false;
    registerPriceUgnot().then((p) => !gone && setNamePrice(p), () => undefined);
    return () => {
      gone = true;
    };
  }, []);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [bulk, setBulk] = useState("");
  const [group, setGroup] = useState("");
  /** The link being edited in place, and its fields while editing. */
  const [editing, setEditing] = useState<number | null>(null);
  const [ed, setEd] = useState<Link>({ label: "", url: "" });
  const [socialUrl, setSocialUrl] = useState("");
  const [socialKindKey, setSocialKindKey] = useState("");
  const [plan, setPlan] = useState<PublishPlan | null>(null);
  const [quickOn, setQuickOn] = useState(false);
  /** A quick edit changed the header but the hub card was not updated yet. */
  const [cardBehind, setCardBehind] = useState(false);
  const [cardSend, setCardSend] = useState<"idle" | "sending" | "failed">("idle");
  /** The page's settings on an earlier hub, carried over at the next publish (ADR-28). */
  const [carry, setCarry] = useState<Carry | null>(null);
  /** Which wallet's page has finished loading ("" for no wallet), so a kept draft is offered only after. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  /** The chain read for this wallet failed: nothing can be published until it succeeds. */
  const [loadFailed, setLoadFailed] = useState(false);
  /** The wallet whose page content was last merged into the draft; later reloads refresh only the chain view. */
  const mergedFor = useRef<string | null>(null);
  /** An unpublished draft kept in this browser, offered back after a reload (F4). */
  const [kept, setKept] = useState<SavedDraft | null>(null);
  /** A draft carried in the link that opened the editor, sent from another device (audit UXC-8). */
  const [linked, setLinked] = useState<Draft | null>(null);

  const address = wallet.status === "connected" ? wallet.account.address : "";
  const draftRef = useRef(draft);
  const touchedRef = useRef(touched);
  useEffect(() => {
    draftRef.current = draft;
    touchedRef.current = touched;
  }, [draft, touched]);

  // When a wallet connects, load what it already owns: its gno.land name and
  // its Noren page, so the editor edits rather than claims again.
  useEffect(() => {
    if (!address) {
      let gone = false;
      Promise.resolve().then(() => !gone && setLoadedFor(""));
      return () => {
        gone = true;
      };
    }
    let gone = false;
    // The first load for this wallet fills the editor from the chain; a reload
    // after a goal, wishlist or paid-link change only refreshes what the chain
    // holds, so unpublished edits stay as they are.
    const first = mergedFor.current !== address;
    (async () => {
      try {
        setLoadFailed(false);
        // Always ask the chain, not this tab's cache: the name may have just been registered.
        forgetName(address);
        const name = await nameOf(address);
        if (gone) return;
        setOwnedName(name);
        const page = await resolvePage(address);
        if (gone) return;
        // Not on the current hub yet (with or without a home realm): read the
        // page's settings from the earlier hub it lives on, to carry them over.
        const earlier = page?.hub ? [] : await getPreviousHubPages(address);
        if (gone) return;
        const previous = earlier[0] ?? null;
        // What the hub carries comes from the two hubs before it (hub/v6 carry.gno).
        const sources = earlier.filter((e) => config.previousHubPaths.slice(0, 2).includes(e.hubPath));
        const walls = previous ? await Promise.all(sources.map((e) => getEmaAt(e.hubPath, address, 100).catch(() => []))) : [];
        if (gone) return;
        setCarry(previous ? {
          ...carryFrom(previous.hubPath, previous.page),
          supporters: carriedSupporters(earlier),
          extraBytes: carriedBytes(sources.flatMap((e) => e.page.recent), walls.flat()),
        } : null);
        const settingsFrom = page?.hub ?? previous?.page ?? null;
        // Typed before the wallet connected, on a wallet that already has a
        // page: keep it as a draft to restore instead of overwriting it silently.
        if (first && (page?.fields || settingsFrom) && touchedRef.current.size > 0) {
          const typed = { draft: draftRef.current, savedAt: Date.now() };
          saveDraft(address, typed.draft);
        }
        if (first && settingsFrom) {
          setDraft((d) => ({
            ...d,
            unit: (UNITS.find((u) => u.key === settingsFrom.unit)?.key ?? d.unit),
            price: gnot(settingsFrom.priceUgnot),
            thanks: md(settingsFrom.thanks),
            listed: settingsFrom.listed,
          }));
        }
        // A wallet with no page yet (or only a page elsewhere) is read too:
        // publishing waits for this, so every path ends by marking it loaded.
        if (!page) {
          mergedFor.current = address;
          setLoadedFor(address);
          return;
        }
        setOtherHome(!!page.otherHome && !page.fields);
        if (!page.fields && !page.hub) {
          mergedFor.current = address;
          setLoadedFor(address);
          return;
        }
        let home: "none" | "current" | "outdated" = "none";
        if (page.fields) {
          const ns = page.homePath.replace(/^gno\.land\/r\//, "").replace(/\/home$/, "");
          home = isCurrentTemplate(await getHomeSource(page.homePath), ns, address) ? "current" : "outdated";
          if (gone) return;
        }
        // The hub's card is compared with the page on every load, so a card
        // left behind by a quick edit is found again later (audit ED-8, FEAT-8).
        if (page.hub && page.fields) {
          const stored = await getHubCard(address).catch(() => undefined);
          if (gone) return;
          if (stored !== undefined) setCardBehind(stored === null || cardDiffers(page.fields, stored));
        }
        setExisting({ name: page.name, homePath: page.homePath, hub: page.hub, home, fields: page.fields });
        if (first && page.fields) {
          setDraft((d) => ({
            ...d,
            name: page.fields!.name,
            bio: page.fields!.bio,
            avatar: page.fields!.avatar,
            theme: (THEMES.find((t) => t.key === page.fields!.theme)?.key ?? "sakura"),
            links: decodeLinks(page.fields!.links),
            social: decodeSocials(page.fields!.social),
            layout: layoutOf(page.fields!.layout),
            hidden: decodeHidden(page.fields!.hidden),
            // A page in the wallet's own address namespace has no nym name to choose.
            useAddress: page.homePath === homePath(address),
          }));
        }
        mergedFor.current = address;
        if (!gone) setLoadedFor(address);
      } catch {
        // A failed read is not "no page": publishing stays off until the page is read.
        if (!gone) setLoadFailed(true);
      }
    })();
    return () => {
      gone = true;
    };
  }, [address, reload]);

  // A link sent from a phone carries its draft in the fragment, which never reaches a server.
  useEffect(() => {
    const fromLink = readDraftLink(window.location.hash);
    if (!fromLink) return;
    let gone = false;
    Promise.resolve().then(() => {
      if (!gone) setLinked(fromLink);
    });
    return () => {
      gone = true;
    };
  }, []);

  function dropLinkedDraft() {
    window.history.replaceState(window.history.state, "", withoutDraft(window.location.href));
    setLinked(null);
  }

  // Once the page is loaded, offer back a draft this browser kept for it.
  useEffect(() => {
    if (loadedFor === null) return;
    const saved = loadDraft(loadedFor);
    let gone = false;
    Promise.resolve().then(() => {
      if (!gone) setKept(saved && JSON.stringify(saved.draft) !== JSON.stringify(draft) ? saved : null);
    });
    return () => {
      gone = true;
    };
    // Only when a page finishes loading: later edits are the owner's own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedFor]);

  // Keep the owner's edits (never the content just read from chain) while a
  // kept draft is not waiting to be restored or discarded.
  useEffect(() => {
    if (loadedFor === null || kept || touched.size === 0) return;
    const t = setTimeout(() => saveDraft(loadedFor, draft), 600);
    return () => clearTimeout(t);
  }, [draft, touched, loadedFor, kept]);

  const nameLocked = !!ownedName;
  const errors = validate(draft, nameLocked || !!existing);
  const candidate = nymName(draft);

  // Live availability check for the chosen name. The effect only records a
  // result for one name; "idle" and "checking" are derived while rendering.
  const skipNameCheck = nameLocked || draft.useAddress || !!errors.nym;
  const nameState = skipNameCheck ? "idle" : nameCheck?.name === candidate ? nameCheck.state : "checking";
  const [nameRetry, setNameRetry] = useState(0);
  useEffect(() => {
    if (skipNameCheck) return;
    let gone = false;
    const t = setTimeout(async () => {
      try {
        const taken = await isNameTaken(candidate);
        if (!gone) setNameCheck({ name: candidate, state: taken ? "taken" : "free" });
      } catch {
        if (!gone) setNameCheck({ name: candidate, state: "error" });
      }
    }, 400);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [candidate, skipNameCheck, nameRetry]);

  const set = <K extends keyof Draft>(step: Step, key: K, value: Draft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setTouched((t) => new Set(t).add(step));
  };

  const setLinks = (links: Link[]) => set("links", "links", links);

  const namespace = nameLocked ? ownedName : draft.useAddress ? address : draft.nymStem ? candidate : "";
  const handle = namespace || "nym-yourname001";
  // The setup checklist (F7): what the page has, from the draft and the chain.
  const items = checklist(draft, {
    nameReady: !!existing || nameLocked || draft.useAddress || nameState === "free" || nameState === "error",
    onHub: !!existing?.hub,
    beforeOpening: !existing,
    hasGoalOrWishes: !!existing?.hub && (existing.hub.goal?.status === "open" || existing.hub.wishes.length > 0),
  });
  const doneCount = items.filter((i) => i.done).length;
  const missing = items.filter((i) => !i.done);

  const showExample = !existing && touched.size === 0;
  const preview = useMemo(() => {
    const priceUgnot = parseGnot(draft.price) ?? 0;
    const hub: HubPage = {
      owner: address, unit: draft.unit, priceUgnot, thanks: draft.thanks, listed: draft.listed,
      openedAt: existing?.hub?.openedAt ?? 0, supporters: existing?.hub?.supporters ?? 0,
      tippedUgnot: existing?.hub?.tippedUgnot ?? 0, withdrawnUgnot: 0, reactions: existing?.hub?.reactions ?? [0, 0, 0, 0],
      recent: existing?.hub?.recent ?? [], goal: existing?.hub?.goal ?? null, goals: existing?.hub?.goals ?? 0,
      wishes: existing?.hub?.wishes ?? [], paidLinks: existing?.hub?.paidLinks ?? [], emaCount: 0, height: 0,
      emaSupportersOnly: existing?.hub?.emaSupportersOnly ?? false, settling: existing?.hub?.settling ?? [],
    };
    return {
      // Hana's example fills the preview only until the creator starts; after
      // that the preview is exactly what publishing sends.
      name: draft.name || (showExample ? EXAMPLE_DRAFT.name : "Your name"),
      bio: draft.bio || (showExample ? EXAMPLE_DRAFT.bio : ""),
      avatar: errors.avatar ? "" : draft.avatar,
      theme: draft.theme,
      links: encodeLinks(draft.links.length || !showExample ? draft.links : EXAMPLE_DRAFT.links),
      social: encodeSocials(draft.social),
      layout: draft.layout,
      hidden: draft.hidden.join(","),
      address, handle, hub, ema: [], height: 0, blockSeconds: config.blockSeconds,
    };
  }, [draft, address, handle, existing, errors.avatar, showExample]);

  const blocking = Object.values(errors).filter(Boolean);
  const nameReady = nameLocked || draft.useAddress || nameState === "free" || nameState === "error";

  function addLink() {
    // shop.example.com is taken as https://shop.example.com.
    const l: Link = { label: label.trim(), url: withScheme(url), ...(group.trim() ? { group: group.trim() } : {}) };
    const probe = validate({ ...draft, links: [l] }, true).links;
    if (probe) {
      toast(probe, "worried");
      return;
    }
    setLinks([...draft.links, l]);
    setLabel("");
    setUrl("");
    toast("Link added");
  }

  function startEdit(i: number) {
    setEditing(i);
    setEd({ ...draft.links[i] });
  }

  function saveEdit() {
    if (editing === null) return;
    const l: Link = { label: ed.label.trim(), url: ed.url.trim(), ...(ed.group?.trim() ? { group: ed.group.trim() } : {}), ...(ed.archived ? { archived: true } : {}) };
    const bad = checkLine(l.label, LIMITS.label) ?? checkUrl(l.url) ?? (l.group ? checkLine(l.group, LIMITS.group) : null);
    if (bad) {
      toast(bad, "worried");
      return;
    }
    setLinks(draft.links.map((x, j) => (j === editing ? l : x)));
    setEditing(null);
  }

  function toggleArchive(i: number) {
    const l = draft.links[i];
    const next: Link = { ...l };
    if (l.archived) delete next.archived;
    else next.archived = true;
    setLinks(draft.links.map((x, j) => (j === i ? next : x)));
    toast(l.archived ? "Back on your page" : "Archived: kept, but hidden from your page");
  }

  function addSocial() {
    const u = socialUrl.trim();
    const s = { kind: socialKindKey || guessKind(u), url: u };
    const bad = checkSocial(s);
    if (bad) {
      toast(bad, "worried");
      return;
    }
    if (draft.social.length >= LIMITS.socials) {
      toast(`A page shows at most ${LIMITS.socials} social links.`, "worried");
      return;
    }
    set("about", "social", [...draft.social, s]);
    setSocialUrl("");
    setSocialKindKey("");
  }

  function move(i: number, by: number) {
    const next = [...draft.links];
    const [l] = next.splice(i, 1);
    next.splice(i + by, 0, l);
    setLinks(next);
  }

  async function startPublish() {
    if (wallet.status === "missing") {
      toast("Install Adena first: it's the gno.land wallet.", "worried");
      return;
    }
    let acc = wallet.status === "connected" ? wallet.account : null;
    if (!acc) {
      try {
        acc = await connect();
      } catch {
        toast("Adena didn't connect. You can try again whenever you like.", "worried");
        return;
      }
    }
    // Until this wallet's page is read from the chain, the editor cannot tell
    // a new page from an existing one: publishing now could claim a second name.
    if (loadedFor !== acc.address) {
      toast(loadFailed ? "Noren couldn't read your page from gno.land. Press Try again." : "Reading your page from the chain. Try again in a moment.", "worried");
      return;
    }
    if (blocking.length) {
      // Show every problem beside its field, and take the person to the first one.
      setTouched(new Set(["name", "look", "about", "tips", "links"]));
      toast(blocking[0] as string, "worried");
      const first = (Object.keys(errors) as (keyof typeof errors)[]).find((k) => errors[k]);
      const anchor = first === "nym" ? "mk-name" : first === "avatar" ? "mk-look" : first === "name" || first === "bio" || first === "social" ? "mk-about" : first === "links" ? "mk-links" : "mk-tips";
      const section = document.getElementById(anchor);
      section?.scrollIntoView({ block: "center" });
      section?.querySelector<HTMLElement>("input, textarea")?.focus({ preventScroll: true });
      return;
    }
    if (!existing && !nameReady) {
      toast(nameState === "taken" ? "That name is taken, or reads like one that is. Try other letters or digits." : "Choose your gno.land name first.", "worried");
      return;
    }
    const ns = existing ? existing.homePath.replace(/^gno\.land\/r\//, "").replace(/\/home$/, "") : nameLocked ? ownedName : draft.useAddress ? acc.address : candidate;
    const s = toSettings(draft);
    const hub = existing?.hub;
    // The hub stores the thank-you note escaped (ADR-11); the draft holds it as typed.
    const settingsChanged = !hub || hub.unit !== s.unit || hub.priceUgnot !== s.priceUgnot || md(hub.thanks).trim() !== s.thanks || hub.listed !== s.listed;
    // The card shows the header; a page on an earlier hub has none here yet.
    const cardChanged = !hub || cardBehind || cardDiffers(toContent(draft), existing?.fields ?? null);
    const blocksChanged = (existing?.fields?.hidden ?? "") !== toContent(draft).hidden;
    setPlan({
      settingsChanged,
      cardChanged,
      blocksChanged,
      quick: quickOn && existing?.home === "current" && acc.address === address,
      mode: !existing || existing.home === "none" ? "claim" : existing.home === "outdated" ? "upgrade" : "edit",
      owner: acc.address,
      register: !existing && !nameLocked && !draft.useAddress ? candidate : null,
      namespace: ns,
      homePath: existing?.homePath ?? homePath(ns),
      draft,
      previous: existing?.fields ?? null,
      carry: hub ? null : carry,
    });
  }

  return (
    <section className="stage">
      <div className="in mk">
        <div className="panel">
          <span className="k"><b>作る</b> {existing ? "edit" : "make"}</span>
          <h1 className="H2">{existing ? "Your page" : "Open your page"}</h1>
          <WalletLine
            wallet={wallet}
            draft={draft}
            onConnect={() =>
              connect().then(
                // The button is gone once connected: keep the keyboard user's place on the wallet line.
                () => requestAnimationFrame(() => document.getElementById("mk-wallet")?.focus({ preventScroll: true })),
                () => toast("Adena didn't connect.", "worried"),
              )
            }
          />
          {cardBehind && existing?.hub && existing.fields && address && touched.size === 0 && (
            <div className="carry" role="status">
              <b>Your card is behind your page.</b> Other projects on gno.land show your card from the Noren hub, and it still has an earlier name, bio, photo or social links.
              {cardSend === "failed" && <span className="hint" role="alert"> That didn&apos;t go through; try again.</span>}
              <div className="row2" style={{ marginTop: 8, flexWrap: "wrap" }}>
                <button className="btn b-shu sm" type="button" disabled={cardSend === "sending"} onClick={() => {
                  const f = existing.fields!;
                  setCardSend("sending");
                  send([setCard(address, f)], { storageBytes: storage.card(false, f.name + f.bio + f.avatar + f.theme + f.social), memo: "noren card" }).then(
                    () => { setCardSend("idle"); setCardBehind(false); toast("Your card is up to date."); },
                    () => setCardSend("failed"),
                  );
                }}>{cardSend === "sending" ? "Confirm in Adena…" : "Update my card"}</button>
              </div>
            </div>
          )}
          {linked && (
            <div className="carry" role="status">
              <b>A draft sent from another device</b> came with this link{linked.name.trim() ? <>: “{linked.name.trim()}”</> : ""}.
              <div className="row2" style={{ marginTop: 8, flexWrap: "wrap" }}>
                <button className="btn b-shu sm" type="button" onClick={() => { setDraft(linked); setTouched(new Set(["name", "look", "about", "tips", "links"])); setKept(null); dropLinkedDraft(); }}>Use this draft</button>
                <button className="btn sm" type="button" onClick={dropLinkedDraft}>Discard</button>
              </div>
            </div>
          )}
          {kept && !linked && (
            <div className="carry" role="status">
              <b>You have changes you did not publish</b>, kept in this browser {ago(kept.savedAt)}.
              <div className="row2" style={{ marginTop: 8, flexWrap: "wrap" }}>
                <button className="btn b-shu sm" type="button" onClick={() => { setDraft({ ...kept.draft, social: kept.draft.social ?? [], layout: kept.draft.layout ?? "stack", hidden: kept.draft.hidden ?? [] }); setTouched(new Set(["name", "look", "about", "tips", "links"])); setKept(null); }}>Restore them</button>
                <button className="btn sm" type="button" onClick={() => { clearDraft(loadedFor ?? ""); setKept(null); }}>Discard</button>
              </div>
            </div>
          )}
          <div className="ringwrap">
            <svg className="ring" viewBox="0 0 46 46" aria-hidden="true">
              <circle cx="23" cy="23" r="19" fill="#fff" stroke="#eadfe6" strokeWidth="5" />
              <circle cx="23" cy="23" r="19" fill="none" stroke="#df4a3d" strokeWidth="5" strokeLinecap="round" strokeDasharray="119.4" strokeDashoffset={119.4 * (1 - doneCount / items.length)} transform="rotate(-90 23 23)" style={{ transition: "stroke-dashoffset .6s" }} />
            </svg>
            <div>
              <b>{missing.length === 0 ? "Your page is complete" : `${doneCount} of ${items.length} done`}</b>
              {missing.length > 0 ? (
                <small className="todo">
                  Still to do:{" "}
                  {missing.map((m, i) => (
                    <span key={m.key}>{i > 0 && " · "}<a href={`#${m.anchor}`}>{m.label}</a></span>
                  ))}
                </small>
              ) : (
                <small>The preview shows your page as fans will see it</small>
              )}
            </div>
          </div>

          {!existing && (
            <div className="example" role="note">
              <span data-koban="wink"><Koban face="wink" style={{ width: 40 }} /></span>
              <span>The preview starts with an example page (Hana&apos;s). Type your own details and it becomes yours.</span>
            </div>
          )}

          <div className="fs" id="mk-type">
            <h2><em className="ok">✓</em>What will your page do?<small>店</small></h2>
            <p className="hint" id="mk-type-hint">These choose which blocks your page shows. You set the goal, the wishlist and paid links further down, and can change them any time after opening.</p>
            <div className="pills intent" role="group" aria-label="What the page does" aria-describedby="mk-type-hint">
              {INTENTS.map((it) => {
                const on = it.shows.every((k) => !draft.hidden.includes(k));
                return (
                  <button key={it.key} type="button" aria-pressed={on} onClick={() => set("look", "hidden", toggleBlocks(draft.hidden, it.shows, on))}>
                    <Icon name={it.icon} />{it.label}
                  </button>
                );
              })}
              <button type="button" aria-pressed={LINKS_ONLY.every((k) => draft.hidden.includes(k))} onClick={() => set("look", "hidden", LINKS_ONLY.every((k) => draft.hidden.includes(k)) ? draft.hidden.filter((k) => !LINKS_ONLY.includes(k)) : [...new Set([...draft.hidden, ...LINKS_ONLY])])}>
                <Icon name="link" />Just links + tips
              </button>
            </div>
            <details className="drawer">
              <summary>Fine-tune blocks</summary>
              <div className="tglist">
                {BLOCKS.map((b) => {
                  const shown = !draft.hidden.includes(b.key);
                  return (
                    <label key={b.key}>
                      <span>{b.label}</span>
                      <button type="button" className="sw2" role="switch" aria-checked={shown} aria-label={b.label} onClick={() => set("look", "hidden", toggleBlocks(draft.hidden, [b.key], shown))} />
                    </label>
                  );
                })}
              </div>
              <small style={{ color: "var(--ink3)" }}>Hidden blocks keep their data.</small>
            </details>
          </div>

          <div className="fs" id="mk-name">
            <h2><em className={nameReady ? "ok" : ""}>{nameReady ? "✓" : "1"}</em>Your gno.land name<small>名前</small></h2>
            {existing || nameLocked ? (
              <>
                <div className="namestate"><span className="chip on"><Icon name="check" /> {existing?.name || ownedName || shortAddress(address)}</span><span>Your page lives at gno.land/u/{existing?.name || ownedName || address}</span></div>
                {otherHome && (
                  <p className="warnbox" style={{ marginTop: 10 }}>
                    gno.land/u/{ownedName} already shows a page you made yourself. Opening Noren there replaces it. That works only if this wallet created that page as a private realm; if not, Adena shows an error and nothing changes.
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="nym" style={{ opacity: draft.useAddress ? 0.45 : 1 }}>
                  <span>nym-</span>
                  <input className="stem" value={draft.nymStem} maxLength={13} placeholder="hanamori" aria-label="nym- name: 5 to 13 lowercase letters" aria-invalid={!!(errors.nym && draft.nymStem)} aria-describedby="mk-name-state" disabled={draft.useAddress}
                    onChange={(e) => set("name", "nymStem", e.target.value.toLowerCase().replace(/[^a-z]/g, ""))} />
                  <input className="dig" value={draft.nymDigits} maxLength={3} inputMode="numeric" aria-label="nym- name: three digits" aria-describedby="mk-name-state" disabled={draft.useAddress}
                    onChange={(e) => set("name", "nymDigits", e.target.value.replace(/\D/g, ""))} />
                </div>
                <div className="namestate" id="mk-name-state" aria-live="polite">
                  {draft.useAddress ? (
                    <><span className="chip on"><Icon name="check" /> Using your address</span><span>Your page will be at gno.land/u/{address ? shortAddress(address) : "your-address"}</span></>
                  ) : errors.nym ? (
                    draft.nymStem && <span className="chip bad"><Icon name="x" /> {errors.nym}</span>
                  ) : nameState === "checking" ? (
                    <span className="chip">Checking {candidate}…</span>
                  ) : nameState === "taken" ? (
                    <span className="chip bad"><Icon name="x" /> {candidate} is taken, or reads like a name someone already has (gno.land treats look-alikes such as l and 1 as the same). Try other digits.</span>
                  ) : nameState === "free" ? (
                    <><span className="chip on"><Icon name="check" /> {candidate} is free</span><span>{namePrice === null || namePrice === 0 ? "Registered in the same signature, with no name fee." : `Registering it costs ${gnot(namePrice)} GNOT, set by gno.land's governance, paid in the same signature.`}</span></>
                  ) : nameState === "error" ? (
<><span className="chip warn">Couldn&apos;t reach gno.land to check {candidate}.</span> <button type="button" className="linkish" onClick={() => setNameRetry((n) => n + 1)}>Check again</button><span>You can still open the page: if the name is taken, the chain refuses it and nothing is registered.</span></>
                  ) : null}
                </div>
                <label className="alt"><input type="checkbox" checked={draft.useAddress} onChange={(e) => set("name", "useAddress", e.target.checked)} /> Skip the name and use my wallet address</label>
                <p className="hint">gno.land&apos;s own names look like <b>nym-yourname123</b>: 5 to 13 letters and any 3 digits, with no name fee. Shorter names are handed out by gno.land&apos;s governance, not by Noren.</p>
              </>
            )}
          </div>

          <div className="fs" id="mk-look">
            <h2><em className={touched.has("look") || existing ? "ok" : ""}>{touched.has("look") || existing ? "✓" : "2"}</em>Curtain, layout &amp; photo<small>暖簾</small></h2>
            <div className="themes" role="group" aria-label="Curtain">
              {THEMES.map((t) => (
                <button key={t.key} type="button" aria-pressed={draft.theme === t.key} onClick={() => set("look", "theme", t.key)}>
                  <span className="sw" style={{ background: t.accent }} />{t.name}
                </button>
              ))}
            </div>
            <div className="layouts" role="group" aria-label="Layout">
              {LAYOUTS.map((l) => (
                <button key={l.key} type="button" aria-pressed={draft.layout === l.key} onClick={() => set("look", "layout", l.key)} title={l.note}>
                  <LayoutGlyph layout={l.key} />
                  <span><b>{l.name}</b><small>{l.note}</small></span>
                </button>
              ))}
            </div>
            <div className="photo">
              <span className="pv2">
                {draft.avatar && !errors.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={draft.avatar.replace(/^ipfs:\/\//, "https://ipfs.filebase.io/ipfs/")} alt="Your photo" />
                ) : <Koban />}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <label className="f" style={{ marginBottom: 4 }}>Photo link (optional)
                  <input className="inp" value={draft.avatar} placeholder="ipfs://…, or a GitHub or imgur image" aria-invalid={!!errors.avatar} aria-describedby="mk-avatar-note" onChange={(e) => set("look", "avatar", e.target.value.trim())} />
                </label>
                {errors.avatar ? (
                  <small id="mk-avatar-note" role="alert" style={{ color: "#9b2a22", fontWeight: 600 }}>{errors.avatar}</small>
                ) : (
                  <small id="mk-avatar-note">Leave it empty and Koban the cat smiles on your page. gno.land shows ipfs://, GitHub and imgur images.</small>
                )}
              </div>
            </div>
          </div>

          <div className="fs" id="mk-about">
            <h2><em className={touched.has("about") || existing ? "ok" : ""}>{touched.has("about") || existing ? "✓" : "3"}</em>About you<small>紹介</small></h2>
            <label className="f">Display name<input className="inp" value={draft.name} maxLength={40} placeholder={`e.g. ${EXAMPLE_DRAFT.name}`} required aria-invalid={touched.has("about") && !!errors.name} aria-describedby={touched.has("about") && errors.name ? "mk-name-err" : undefined} onChange={(e) => set("about", "name", e.target.value)} /></label>
            {touched.has("about") && errors.name && <p className="hint" id="mk-name-err" role="alert">{errors.name}</p>}
            <label className="f">Bio<textarea className="inp" rows={2} maxLength={160} value={draft.bio} placeholder={`e.g. ${EXAMPLE_DRAFT.bio}`} onChange={(e) => set("about", "bio", e.target.value.replace(/\n/g, " "))} /></label>
            <div className="f" role="group" aria-label="Social links">
              Social links <small style={{ color: "var(--ink3)", fontWeight: 600 }}>shown as logos under your name, up to {LIMITS.socials}</small>
              {draft.social.length > 0 && (
                <div className="socl">
                  {draft.social.map((s, i) => {
                    const k = socialKind(s.kind);
                    return (
                      <span className="soci" key={`${s.kind}-${i}`}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill={k?.color} d={k?.path} /></svg>
                        <span className="t">{k?.name}<small>{s.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 30)}</small></span>
                        <button type="button" aria-label={`Remove ${k?.name ?? "social link"}`} onClick={() => set("about", "social", draft.social.filter((_, j) => j !== i))}><Icon name="trash" /></button>
                      </span>
                    );
                  })}
                </div>
              )}
              <div className="r3">
                <label className="f">Profile address<input className="inp" value={socialUrl} placeholder="https://github.com/you" onChange={(e) => { setSocialUrl(e.target.value); setSocialKindKey(""); }} onKeyDown={(e) => e.key === "Enter" && addSocial()} /></label>
                <label className="f">Site<select className="inp" value={socialKindKey || (socialUrl ? guessKind(socialUrl.trim()) : "website")} onChange={(e) => setSocialKindKey(e.target.value)}>
                  {SOCIAL_KINDS.map((k) => <option key={k.key} value={k.key}>{k.name}</option>)}
                </select></label>
                <button className="btn sm" type="button" onClick={addSocial} disabled={!socialUrl.trim()}>Add</button>
              </div>
              {errors.social && <p className="hint" role="alert">{errors.social}</p>}
            </div>
          </div>

          <div className="fs" id="mk-tips">
            <h2><em className={touched.has("tips") || existing ? "ok" : ""}>{touched.has("tips") || existing ? "✓" : "4"}</em>What do fans buy you?<small>投げ銭</small></h2>
            <div className="units" role="group" aria-label="Tip unit">
              {UNITS.map((u) => (
                <button key={u.key} type="button" aria-pressed={draft.unit === u.key} onClick={(e) => { set("tips", "unit", u.key); burstFrom(e.currentTarget, 6); }}>
                  <svg><use href={`#i-${u.key}`} /></svg>{u.name}
                </button>
              ))}
            </div>
            <div className="r2" style={{ marginTop: 10 }}>
              <label className="f">Price of one (GNOT)<input className="inp" inputMode="decimal" value={draft.price} required aria-invalid={!!errors.price} aria-describedby={errors.price ? "mk-price-err" : undefined} onChange={(e) => set("tips", "price", e.target.value)} /></label>
              <label className="f">Thank-you note fans see<input className="inp" maxLength={120} value={draft.thanks} placeholder={`e.g. ${EXAMPLE_DRAFT.thanks}`} onChange={(e) => set("tips", "thanks", e.target.value)} /></label>
            </div>
            {errors.price && <p className="hint" id="mk-price-err" role="alert">{errors.price}</p>}
            <label className="alt"><input type="checkbox" checked={draft.listed} onChange={(e) => set("tips", "listed", e.target.checked)} /> List my page in Discover (the Noren street)</label>
            <p className="hint">Lets new fans find you. Your page is public on gno.land either way.</p>
          </div>

          <div className="fs" id="mk-links">
            <h2><em className={touched.has("links") || existing ? "ok" : ""}>{touched.has("links") || existing ? "✓" : "5"}</em>Links<small>部品</small></h2>
            <div className="ll">
              {draft.links.length === 0 && <small style={{ color: "var(--ink3)" }}>No links yet. Add your shop, videos or socials.</small>}
              {draft.links.map((l, i) => editing === i ? (
                <div className="li editing" key={`edit-${i}`}>
                  <div className="r3">
                    <label className="f">Label<input className="inp" value={ed.label} maxLength={LIMITS.label} autoFocus onChange={(e) => setEd({ ...ed, label: e.target.value })} /></label>
                    <label className="f">Link<input className="inp" value={ed.url} onChange={(e) => setEd({ ...ed, url: e.target.value })} onKeyDown={(e) => e.key === "Enter" && saveEdit()} /></label>
                    <label className="f">Group<input className="inp" value={ed.group ?? ""} maxLength={LIMITS.group} list="mk-groups" placeholder="none" onChange={(e) => setEd({ ...ed, group: e.target.value })} /></label>
                  </div>
                  <div className="row2">
                    <button className="btn b-shu sm" type="button" onClick={saveEdit}>Save link</button>
                    <button className="btn sm" type="button" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <div className={`li${l.archived ? " arch" : ""}`} key={`${l.url}-${i}`}>
                  <span><Icon name="link" /></span>
                  <span className="t">{l.label}{l.group && <em className="grp">{l.group}</em>}{l.archived && <em className="grp">archived</em>}<small>{l.url.replace(/^https?:\/\//, "").slice(0, 28)}</small></span>
                  <span className="ops">
                    <button type="button" aria-label={`Edit ${l.label}`} disabled={editing !== null} onClick={() => startEdit(i)}><Icon name="brush" /></button>
                    <button type="button" aria-label={l.archived ? `Show ${l.label} again` : `Archive ${l.label}`} aria-pressed={!!l.archived} disabled={editing !== null} onClick={() => toggleArchive(i)}><Icon name="book" /></button>
                    <button type="button" aria-label={`Move ${l.label} up`} disabled={i === 0 || editing !== null} onClick={() => move(i, -1)}><Icon name="up" /></button>
                    <button type="button" aria-label={`Move ${l.label} down`} disabled={i === draft.links.length - 1 || editing !== null} onClick={() => move(i, 1)}><Icon name="down" /></button>
                    <button type="button" aria-label={`Remove ${l.label}`} disabled={editing !== null} onClick={() => setLinks(draft.links.filter((_, j) => j !== i))}><Icon name="trash" /></button>
                  </span>
                </div>
              ))}
              <datalist id="mk-groups">{[...new Set(draft.links.map((l) => l.group).filter(Boolean))].map((g) => <option key={g} value={g} />)}</datalist>
            </div>
            <div className="r4">
              <label className="f">Label<input className="inp" value={label} maxLength={48} placeholder="My zine" onChange={(e) => setLabel(e.target.value)} /></label>
              <label className="f">Link<input className="inp" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLink()} /></label>
              <label className="f">Group<input className="inp" value={group} maxLength={LIMITS.group} list="mk-groups" placeholder="Optional: Shop, Videos…" onChange={(e) => setGroup(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLink()} /></label>
              <button className="btn sm" type="button" onClick={addLink}>Add</button>
            </div>
            <details className="drawer">
              <summary>Moving from Linktree or Bento? Paste your links</summary>
              <textarea className="inp" rows={3} style={{ marginTop: 8 }} aria-label="Links to bring over, one per line" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={"One per line, like:\nMy shop - https://shop.example\nhttps://youtube.com/@me"} />
              <button className="btn sm" type="button" style={{ marginTop: 8 }} onClick={() => {
                const { links, skipped } = parseBulk(bulk);
                if (!links.length) { toast("No http(s) links found", "worried"); return; }
                setLinks([...draft.links, ...links].slice(0, 24));
                setBulk("");
                toast(`${links.length} link${links.length > 1 ? "s" : ""} brought over${skipped ? `, ${skipped} skipped` : ""}`);
              }}>Bring them over</button>
            </details>
            {errors.links && <p className="hint" role="alert">{errors.links}</p>}
          </div>

          {existing && (
            <div className="fs" id="mk-goal">
              <h2><em className={existing.hub?.goal ? "ok" : ""}>{existing.hub?.goal ? "✓" : "6"}</em>Goal<small>目標</small></h2>
              <GoalPanel owner={address} hub={existing.hub} onChanged={() => setReload((n) => n + 1)} />
            </div>
          )}

          {existing && (
            <div className="fs">
              <h2><em className={existing.hub?.wishes.length ? "ok" : ""}>{existing.hub?.wishes.length ? "✓" : "7"}</em>Wishlist<small>願い</small></h2>
              <WishPanel key={JSON.stringify(existing.hub?.wishes ?? [])} owner={address} hub={existing.hub} onChanged={() => setReload((n) => n + 1)} />
            </div>
          )}

          {existing && (
            <div className="fs">
              <h2><em className={existing.hub?.paidLinks.length ? "ok" : ""}>{existing.hub?.paidLinks.length ? "✓" : "8"}</em>Paid links<small>限定</small></h2>
              <PaidLinkPanel owner={address} hub={existing.hub} onChanged={() => setReload((n) => n + 1)} />
            </div>
          )}

          {existing?.home === "current" && address && (
            <div className="fs">
              <h2><em className={quickOn ? "ok" : ""}>{quickOn ? "✓" : "9"}</em>Quick edits<small>らくらく</small></h2>
              <QuickEdits owner={address} homePath={existing.homePath} onChange={setQuickOn} />
            </div>
          )}

          <div className="pub">
            <div className="row2">
              <span className="hanko" style={{ width: 36, height: 36, fontSize: 16 }}>開</span>
              <div>
                <b style={{ fontFamily: "var(--round)" }}>{existing ? "Publish your changes" : "Ready to open?"}</b>
                <small style={{ display: "block" }}>
                  {existing?.home === "outdated" ? `One signature in Adena · moves your page to the newest Noren template, keeping your content · up to ${gnot(upgradeCostUgnot(toContent(draft)) + depositUgnot(carry ? carryStorageBytes(carry) : 0))} GNOT of network fee and storage` : existing?.home === "current" ? (quickOn ? "Quick edits are on · content publishes with no wallet window; price, thanks or listing changes ask Adena once" : "One signature in Adena · a small network fee") : `One signature in Adena · up to ${gnot((claimCostUgnot(!nameLocked && !draft.useAddress, toContent(draft)) + (!nameLocked && !draft.useAddress ? namePrice ?? 0 : 0)) + depositUgnot(carry ? carryStorageBytes(carry) : 0))} GNOT, paid to gno.land, not Noren: the network fee and a storage deposit for your page. Adena may show a smaller figure, because gno.land charges for your page's code a moment after you sign. Only what is used is charged.`}
                </small>
              </div>
            </div>
            {carry && <CarryNote carry={carry} owner={address} />}
            {wallet.status === "missing" && <GetReady what="Opening a page" link={() => draftLink(window.location.origin, draft)} />}
            {!existing && wallet.status === "connected" && wallet.account.balanceKnown && wallet.account.balanceUgnot < (claimCostUgnot(!nameLocked && !draft.useAddress, toContent(draft)) + (!nameLocked && !draft.useAddress ? namePrice ?? 0 : 0)) && (
              <p className="warnbox" role="status">
                Your wallet holds {gnot(wallet.account.balanceUgnot)} GNOT and opening needs up to {gnot((claimCostUgnot(!nameLocked && !draft.useAddress, toContent(draft)) + (!nameLocked && !draft.useAddress ? namePrice ?? 0 : 0)))}.
                {isTestnet() && <> <a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Get free test GNOT from the faucet</a>, then come back: your draft is kept in this browser.</>}
              </p>
            )}
            <div className="row2" style={{ marginTop: 12 }}>
              <button className="btn b-shu" type="button" onClick={startPublish} disabled={!!address && loadedFor !== address}>{address && loadedFor !== address ? (loadFailed ? "Couldn't read your page" : "Reading your page…") : existing ? "Publish changes" : "Open my page"}</button>
              {loadFailed && <button className="btn sm" type="button" onClick={() => setReload((n) => n + 1)}>Try again</button>}
              {wallet.status === "connected" && <span className="chip"><Icon name="wallet" />Adena · {wallet.account.balanceKnown ? `${gnot(wallet.account.balanceUgnot)} GNOT` : "balance unavailable"}</span>}
            </div>
          </div>
        </div>
        {/* On a phone the editor comes first; this pill jumps to the preview below it (audit UXC-14). */}
        <PreviewPill />
        {/* A picture of the page, not a second page: kept out of the tab order and the screen reader's outline. */}
        <div className="prev" id="mk-preview" inert aria-hidden="true">
          <div className="lbl"><span className="chip"><Icon name="sparkle" />Live preview</span></div>
          <div className="phone"><div className="screen"><div className="notch" /><div className="scroll"><PageCard data={preview} actions={PREVIEW_ACTIONS} /></div></div></div>
        </div>
      </div>
      {plan && (
        <PublishDialog
          plan={plan}
          onClose={(sent) => {
            setPlan(null);
            // A transaction went out (live or still being enabled): read what the chain holds now.
            if (sent) {
              forgetName(address);
              setReload((n) => n + 1);
            }
          }}
          onDone={(p, o) => {
            // A quick edit leaves the card behind; any other publish sent it.
            setCardBehind(o.cardBehind);
            clearDraft(address);
            clearDraft("");
            setCarry(null);
            setTouched(new Set());
            if (p.register) setOwnedName(p.register);
            forgetName(address);
            setExisting({ name: p.register ?? existing?.name ?? ownedName, homePath: p.homePath, hub: existing?.hub ?? null, home: "current", fields: toContent(p.draft) });
            // The hub view (settings, wishlist, card) comes from the chain, not from the form.
            setReload((n) => n + 1);
          }}
        />
      )}
    </section>
  );
}

/** On a narrow screen, a pill that scrolls to the live preview; it steps aside while the preview is in view. */
function PreviewPill() {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const preview = document.getElementById("mk-preview");
    if (!preview || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.2 });
    io.observe(preview);
    return () => io.disconnect();
  }, []);
  function show() {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("mk-preview")?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
  }
  return (
    <button className={`btn sm peek${inView ? " off" : ""}`} type="button" onClick={show} tabIndex={inView ? -1 : 0} aria-hidden={inView}>
      <Icon name="sparkle" /> See the preview
    </button>
  );
}

function WalletLine({ wallet, draft, onConnect }: { wallet: ReturnType<typeof useWallet>["state"]; draft: Draft; onConnect: () => void }) {
  if (wallet.status === "checking") return null;
  if (wallet.status === "missing" && onMobile()) {
    return (
      <div className="example phone"><Koban face="wink" style={{ width: 40, display: "block", flex: "none" }} />
        <span>
          Noren publishes with Adena, the gno.land wallet, which runs as a browser extension on a computer. Fill in your page here, then send it to your computer to publish: your draft goes with the link.
          <span className="phone-actions"><SendToComputer title="My Noren page draft" link={() => draftLink(window.location.origin, draft)} /></span>
        </span>
      </div>
    );
  }
  if (wallet.status === "missing") {
    return (
      <div className="example"><Koban face="worried" style={{ width: 40, display: "block", flex: "none" }} />
        <span>Noren uses Adena, the gno.land wallet. <a href="https://adena.app" target="_blank" rel="noopener noreferrer">Get Adena (2 minutes) ↗</a>, then come back.</span>
      </div>
    );
  }
  if (wallet.status === "disconnected") {
    return (
      <div className="example"><Koban face="wink" style={{ width: 40, display: "block", flex: "none" }} />
        <span>Fill in your page now and connect Adena when you publish. <button className="ghost" type="button" onClick={onConnect}>Connect now</button></span>
      </div>
    );
  }
  return (
    // Focusable so the editor can move focus here once Connect now has gone.
    <div className="example" id="mk-wallet" tabIndex={-1}><Koban face="happy" style={{ width: 40, display: "block", flex: "none" }} />
      <span>Connected as <b>{shortAddress(wallet.account.address)}</b>{!wallet.rightNetwork && " · Adena will ask to switch to the gno.land testnet"}</span>
    </div>
  );
}

/** What moves to the current hub at this publish, and what stays where it is (ADR-28). */
function CarryNote({ carry, owner }: { carry: Carry; owner: string }) {
  const moving = [
    "your tip settings",
    ...(carry.wishCount ? [`your wishlist (${carry.wishCount})`] : []),
    ...(carry.paidLinks.length ? [`${carry.paidLinks.length} paid link${carry.paidLinks.length === 1 ? "" : "s"}, still open for everyone who paid`] : []),
  ];
  return (
    <div className="carry" role="note">
      <b>Your page moves to the new Noren hub.</b> Coming along in the same signature: {moving.join(", ")}.
      {carry.supporters > 0 && <> Your {carry.supporters} supporter{carry.supporters === 1 ? "" : "s"} come{carry.supporters === 1 ? "s" : ""} along with their seals, and so do your recent support and the wishes on your wall. Reactions start again.</>}
      {carry.goal && (
        <>
          {" "}Your goal &ldquo;{md(carry.goal.title)}&rdquo; settles where it was pledged:{" "}
          <a href={`${config.gnowebUrl}${webPath(carry.fromHub)}:page/${owner}`} target="_blank" rel="noopener noreferrer">see it on the earlier hub ↗</a>
        </>
      )}
    </div>
  );
}

/** "just now", "5 minutes ago", "2 hours ago", "3 days ago". */
function ago(at: number): string {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

/** A small sketch of each layout for the picker. */
function LayoutGlyph({ layout }: { layout: string }) {
  const bar = (x: number, y: number, w: number, k: string) => <rect key={k} x={x} y={y} width={w} height="5" rx="2.5" />;
  const rows: React.ReactNode[] = [];
  if (layout === "cards") for (let i = 0; i < 4; i++) rows.push(<rect key={i} x={i % 2 ? 23 : 5} y={i < 2 ? 18 : 31} width="16" height="10" rx="3" />);
  else if (layout === "grid") for (let i = 0; i < 6; i++) rows.push(bar(4 + (i % 3) * 12, i < 3 ? 20 : 28, 10, String(i)));
  else if (layout === "split") rows.push(<circle key="c" cx="12" cy="24" r="5" />, bar(24, 17, 16, "a"), bar(24, 25, 16, "b"), bar(24, 33, 16, "d"));
  else if (layout === "minimal") rows.push(bar(10, 20, 24, "a"), bar(10, 27, 20, "b"), bar(10, 34, 22, "d"));
  else rows.push(bar(9, 20, 26, "a"), bar(9, 27, 26, "b"), bar(9, 34, 26, "d"));
  return (
    <svg className="lg" viewBox="0 0 44 42" aria-hidden="true">
      {layout !== "minimal" && <rect x="0" y="0" width="44" height="9" rx="3" className="cur" />}
      {layout !== "split" && <circle cx="22" cy={layout === "minimal" ? 9 : 11} r="4" />}
      {rows}
    </svg>
  );
}

/** Shows keys when they are hidden, or hides them when shown. */
function toggleBlocks(hidden: BlockKey[], keys: readonly BlockKey[], hide: boolean): BlockKey[] {
  return hide ? [...new Set([...hidden, ...keys])] : hidden.filter((k) => !keys.includes(k));
}

/** The preview looks live; its buttons say where the real ones work. */
const PREVIEW_ACTIONS = {
  onTip: () => toast("This is the preview. Fans tip from your live page."),
};
