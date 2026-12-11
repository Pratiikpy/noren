// Builds the transaction messages the app asks Adena to sign. The shapes are
// the ones proven with Adena 1.23.1 on onyx in Phase 0 (TEST-PLAN T-5, T-21):
// a register, an addpkg and a hub call in one transaction.

import { config } from "./config";
import { homeFiles, type HomeContent } from "./home-source";

export type AdenaMessage =
  | { type: "/vm.m_call"; value: { caller: string; send: string; max_deposit: string; pkg_path: string; func: string; args: string[] } }
  | { type: "/vm.m_addpkg"; value: { creator: string; package: { name: string; path: string; files: { name: string; body: string }[] }; send: string; max_deposit: string } }
  | SessionMessage;

/** The auth messages that create and end quick-edit sessions (session.ts). */
export type SessionMessage =
  | {
      type: "/auth.m_create_session";
      value: { creator: string; session_key: { type_url: string; value: string }; expires_at: string; allow_paths: string[]; spend_limit: string; spend_period: string };
    }
  | { type: "/auth.m_revoke_session"; value: { creator: string; session_key: { type_url: string; value: string } } }
  | { type: "/auth.m_revoke_all_sessions"; value: { creator: string } };

// Network costs (gas, fee, storage deposit) live in costs.ts.

export function call(caller: string, pkg: string, func: string, args: string[], sendUgnot = 0): AdenaMessage {
  return {
    type: "/vm.m_call",
    value: { caller, send: sendUgnot > 0 ? `${sendUgnot}ugnot` : "", max_deposit: "", pkg_path: pkg, func, args },
  };
}

export function hubCall(caller: string, func: string, args: string[], sendUgnot = 0): AdenaMessage {
  return call(caller, config.hubPath, func, args, sendUgnot);
}

export type PageSettings = { unit: string; priceUgnot: number; thanks: string; listed: boolean };

/**
 * The claim: register the gno.land name (when one is chosen), deploy the
 * home realm with its first content, and open the page in the hub, all in one
 * signature.
 */
export function claimMessages(args: {
  owner: string;
  /** Where the home realm goes: the owner's gno.land name, or their address. */
  namespace: string;
  /** True when the name is new and must be registered in the same signature. */
  register: boolean;
  /** What r/sys/namereg charges for a name (registerPriceUgnot), sent with Register. */
  registerPriceUgnot?: number;
  content: HomeContent;
  settings: PageSettings;
  /**
   * Whether to send the hub settings too. A claim always does; moving an
   * existing page onto a new template only does when they changed.
   */
  withSettings?: boolean;
}): AdenaMessage[] {
  const { owner, namespace, register, content, settings, withSettings = true, registerPriceUgnot = 0 } = args;
  if (register && !/^nym-[a-z]{5,13}\d{3}$/.test(namespace)) throw new Error("only nym- names can be registered here");
  const { path, files } = homeFiles(namespace, owner, content);
  const msgs: AdenaMessage[] = [];
  if (register) msgs.push(call(owner, config.nameRegistry, "Register", [namespace], registerPriceUgnot));
  msgs.push({
    type: "/vm.m_addpkg",
    value: { creator: owner, package: { name: "home", path, files }, send: "", max_deposit: "" },
  });
  if (withSettings) msgs.push(openPage(owner, settings));
  msgs.push(setCard(owner, content));
  return msgs;
}

export function openPage(owner: string, s: PageSettings): AdenaMessage {
  return hubCall(owner, "OpenPage", [s.unit, String(s.priceUgnot), s.thanks, String(s.listed)]);
}

/** The card other realms show for the page (hub v4 SetCard): the home page's header fields. */
export function setCard(owner: string, c: HomeContent): AdenaMessage {
  return hubCall(owner, "SetCard", [c.name, c.bio, c.avatar, c.theme, c.social]);
}

/** Whether two versions of a page show a different card. */
export function cardDiffers(a: HomeContent, b: Pick<HomeContent, "name" | "bio" | "avatar" | "theme" | "social"> | null): boolean {
  return !b || a.name !== b.name || a.bio !== b.bio || a.avatar !== b.avatar || a.theme !== b.theme || a.social !== b.social;
}

/** Which hub blocks the page hides (home SetBlocks, ADR-34). */
export function setBlocks(owner: string, home: string, hidden: string): AdenaMessage {
  return call(owner, home, "SetBlocks", [hidden]);
}

export function publish(owner: string, home: string, c: HomeContent): AdenaMessage {
  return call(owner, home, "Publish", [c.name, c.bio, c.avatar, c.theme, c.links, c.social, c.layout]);
}

export function tip(fan: string, page: string, ugnot: number, message: string): AdenaMessage {
  return hubCall(fan, "Tip", [page, message], ugnot);
}

/** A pledge names its goal, so it can never land on a goal the backer did not choose (hub/v5). */
export function pledge(fan: string, page: string, goalId: number, ugnot: number, message: string): AdenaMessage {
  return hubCall(fan, "Pledge", [page, String(goalId), message], ugnot);
}

export function refund(fan: string, page: string, goalId: number): AdenaMessage {
  return hubCall(fan, "Refund", [page, String(goalId)]);
}

export function withdraw(owner: string): AdenaMessage {
  return hubCall(owner, "Withdraw", []);
}

export function setGoal(owner: string, title: string, targetUgnot: number, blocks: number): AdenaMessage {
  return hubCall(owner, "SetGoal", [title, String(targetUgnot), String(blocks)]);
}

export function cancelGoal(owner: string): AdenaMessage {
  return hubCall(owner, "CancelGoal", []);
}

/** encoded is checkWishes' output: one "<name>\t<icon>\t<ugnot>" line per wish. */
export function setWishes(owner: string, encoded: string): AdenaMessage {
  return hubCall(owner, "SetWishes", [encoded]);
}

export function react(fan: string, page: string, kind: string): AdenaMessage {
  return hubCall(fan, "React", [page, kind]);
}

export function hangEma(fan: string, page: string, text: string): AdenaMessage {
  return hubCall(fan, "HangEma", [page, text]);
}

export function pinEma(owner: string, id: number): AdenaMessage {
  return hubCall(owner, "PinEma", [String(id)]);
}

export function hideEma(owner: string, id: number): AdenaMessage {
  return hubCall(owner, "HideEma", [String(id)]);
}

/** The owner chooses who can hang wishes: everyone, or only supporters. */
export function setEmaWall(owner: string, supportersOnly: boolean): AdenaMessage {
  return hubCall(owner, "SetEmaWall", [String(supportersOnly)]);
}

export function setPaidLink(owner: string, id: string, label: string, priceUgnot: number, secretHash: string): AdenaMessage {
  return hubCall(owner, "SetPaidLink", [id, label, String(priceUgnot), secretHash]);
}

export function removePaidLink(owner: string, id: string): AdenaMessage {
  return hubCall(owner, "RemovePaidLink", [id]);
}

/** secretHash is the link's hash as the buyer saw it; the hub refuses if it changed. */
export function unlock(fan: string, page: string, id: string, secretHash: string, priceUgnot: number): AdenaMessage {
  return hubCall(fan, "Unlock", [page, id, secretHash], priceUgnot);
}
