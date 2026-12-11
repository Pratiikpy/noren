"use client";

// The free actions on a page: reactions, hanging a wish on the ema wall, and
// the owner's pin and hide. Each is one small transaction (a network fee and
// a little storage, no payment), so they run straight from a button with a
// toast instead of a sheet. The hub enforces every rule; this checks the ones
// it can before Adena opens, and re-reads the page from the chain after.

import { useEffect, useState } from "react";

import { send, WalletError } from "@/lib/adena";
import { chainHeight, getEma, isSupporter, reactedKinds } from "@/lib/chain";
import { depositUgnot, feeUgnot, storage } from "@/lib/costs";
import { onMobile } from "@/lib/device";
import { checkLine, gnot, LIMITS } from "@/lib/gno";
import { hangEma, hideEma, pinEma, react, setEmaWall, type AdenaMessage } from "@/lib/tx";
import type { useWallet } from "@/lib/use-wallet";
import type { HubPage } from "@/lib/views";

import { toast } from "./Toast";

type Wallet = ReturnType<typeof useWallet>;

/** hub v3 EmaCooldownBlocks. */
const EMA_COOLDOWN_BLOCKS = 10;

const SUPPORTERS_ONLY = "Only this page's supporters can hang wishes here. Support the page first, then hang yours.";

/** The hub's refusals, said in plain words. */
function friendly(message: string): string {
  if (/just hung a wish/.test(message)) return "You just hung a wish here. Wait about a minute before the next one.";
  if (/already reacted/.test(message)) return "You already reacted with that one.";
  if (/only this page's supporters can hang wishes/.test(message)) return SUPPORTERS_ONLY;
  if (/many new visitors/.test(message)) return "Lots of new visitors are hanging wishes right now. Try again in a few minutes, or support the page to skip the wait.";
  return message;
}

export function useCommunity(hub: HubPage | null, wallet: Wallet, reread: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [reactedFor, setReacted] = useState<{ viewer: string; kinds: Set<string> }>({ viewer: "", kinds: new Set() });
  const [recheck, setRecheck] = useState(0);
  const viewer = wallet.state.status === "connected" ? wallet.state.account.address : "";
  const owner = hub?.owner ?? "";

  useEffect(() => {
    if (!viewer || !owner) return;
    let gone = false;
    reactedKinds(owner, viewer).then((kinds) => !gone && setReacted({ viewer, kinds: new Set(kinds) }), () => undefined);
    return () => {
      gone = true;
    };
  }, [viewer, owner, recheck]);

  const reacted = viewer && reactedFor.viewer === viewer ? reactedFor.kinds : new Set<string>();
  const isOwner = !!viewer && viewer === owner;

  /** The connected address, connecting Adena first if needed. */
  async function who(): Promise<string | null> {
    if (wallet.state.status === "connected") return wallet.state.account.address;
    if (wallet.state.status === "missing") {
      toast(
        onMobile()
          ? "Reactions and wishes are signed with Adena, which runs as a browser extension on a computer."
          : "Reactions and wishes are signed with Adena, the gno.land wallet.",
        "worried",
        { href: "https://adena.app", label: onMobile() ? "About Adena" : "Get Adena" },
      );
      return null;
    }
    try {
      return (await wallet.connect()).address;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Adena didn't connect.", "worried");
      return null;
    }
  }

  /** Runs one action; resolves true when it went through. */
  type Plan = { messages: AdenaMessage[]; storageBytes: number } | string;
  async function run(key: string, build: (me: string) => Plan | Promise<Plan>, done: string): Promise<boolean> {
    if (busy || !hub) return false;
    const me = await who();
    if (!me) return false;
    let plan: Plan;
    try {
      plan = await build(me);
    } catch {
      plan = "Couldn't read the page from the chain. Try again in a moment.";
    }
    if (typeof plan === "string") {
      toast(plan, "worried");
      return false;
    }
    setBusy(key);
    // Each is a small transaction: say what it costs before Adena opens.
    const cost = feeUgnot(plan.messages) + depositUgnot(plan.storageBytes);
    toast(`Approve in Adena: about ${gnot(cost)} GNOT to gno.land for the network fee and storage. You can close Adena once it says the transaction was sent.`);
    try {
      await send(plan.messages, { storageBytes: plan.storageBytes, memo: "noren" });
      toast(done);
      reread();
      setRecheck((n) => n + 1);
      return true;
    } catch (e) {
      toast(friendly(e instanceof WalletError || e instanceof Error ? e.message : "Something went wrong."), "worried");
      return false;
    } finally {
      setBusy(null);
    }
  }

  return {
    busy,
    reacted,
    isOwner,
    react: (kind: string) =>
      run(`react:${kind}`, async (me) => {
        // Read fresh from the chain: a stale or failed earlier read must not cost a fee for a refused reaction.
        const kinds = await reactedKinds(owner, me);
        if (kinds.includes(kind)) return "You already reacted with that one.";
        return { messages: [react(me, owner, kind)], storageBytes: storage.react(kinds.length === 0) };
      }, "Reaction sent"),
    hang: (text: string) =>
      run("hang", async (me) => {
        const t = text.trim();
        const bad = checkLine(t, LIMITS.message);
        if (bad) return t ? bad : "Write a short wish first.";
        // The hub lets a wallet hang one wish per page every 10 blocks.
        const [height, wall] = await Promise.all([chainHeight(), getEma(owner, 20)]);
        const mine = wall.filter((e) => e.fan === me).reduce((h, e) => Math.max(h, e.height), 0);
        if (mine && height - mine < EMA_COOLDOWN_BLOCKS) return "You just hung a wish here. Wait about a minute before the next one.";
        if (hub?.emaSupportersOnly && me !== owner && !(await isSupporter(owner, me))) return SUPPORTERS_ONLY;
        return { messages: [hangEma(me, owner, t)], storageBytes: storage.ema(hub?.emaCount ?? 0, t) };
      }, "Your wish is on the wall"),
    pin: (id: number) =>
      run(`pin:${id}`, (me) => (me !== owner ? "Only the page's owner can pin wishes." : { messages: [pinEma(me, id)], storageBytes: 200 }), "Done"),
    hide: (id: number) =>
      run(`hide:${id}`, (me) => (me !== owner ? "Only the page's owner can hide wishes." : { messages: [hideEma(me, id)], storageBytes: 50 }), "Done"),
    setWall: (supportersOnly: boolean) =>
      run("wall", (me) => (me !== owner ? "Only the page's owner can change who hangs wishes." : { messages: [setEmaWall(me, supportersOnly)], storageBytes: 50 }),
        supportersOnly ? "Only supporters can hang wishes now" : "Everyone can hang wishes again"),
  };
}
