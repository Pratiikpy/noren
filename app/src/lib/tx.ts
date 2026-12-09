// Builds the transaction messages the app asks Adena to sign. The shapes are
// the ones proven with Adena 1.23.1 on onyx in Phase 0 (TEST-PLAN T-5, T-21):
// a register, an addpkg and a hub call in one transaction.

import { config } from "./config";
import { homeFiles, type HomeContent } from "./home-source";

export type AdenaMessage =
  | { type: "/vm.m_call"; value: { caller: string; send: string; max_deposit: string; pkg_path: string; func: string; args: string[] } }
  | { type: "/vm.m_addpkg"; value: { creator: string; package: { name: string; path: string; files: { name: string; body: string }[] }; send: string; max_deposit: string } };

/**
 * Storage deposits measured on onyx (TEST-PLAN T-13), with room to spare:
 * the one-signature claim locked 2,314 bytes (0.2314 GNOT) with a small page.
 */
export const DEPOSIT = { claim: 350_000, publish: 60_000, fanFirst: 20_000 } as const;

/** Gas for each message kind, measured on onyx with room to spare. */
export const GAS = { call: 15_000_000, addpkg: 40_000_000 } as const;
/** onyx and mainnet charge 1 ugnot per 1,000 gas; we offer twice the floor. */
export const UGNOT_PER_KILOGAS = 2;

export function feeFor(messages: AdenaMessage[]): { gasWanted: number; gasFee: number } {
  const gasWanted = messages.reduce((g, m) => g + (m.type === "/vm.m_addpkg" ? GAS.addpkg : GAS.call), 0);
  return { gasWanted, gasFee: Math.ceil((gasWanted / 1000) * UGNOT_PER_KILOGAS) };
}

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
 * The claim: register the free gno.land name (when one is chosen), deploy the
 * home realm with its first content, and open the page in the hub, all in one
 * signature.
 */
export function claimMessages(args: {
  owner: string;
  /** Where the home realm goes: the owner's gno.land name, or their address. */
  namespace: string;
  /** True when the name is new and must be registered in the same signature. */
  register: boolean;
  content: HomeContent;
  settings: PageSettings;
}): AdenaMessage[] {
  const { owner, namespace, register, content, settings } = args;
  if (register && !/^nym-[a-z]{5,13}\d{3}$/.test(namespace)) throw new Error("only nym- names can be registered here");
  const { path, files } = homeFiles(namespace, owner, content);
  const msgs: AdenaMessage[] = [];
  if (register) msgs.push(call(owner, config.nameRegistry, "Register", [namespace]));
  msgs.push({
    type: "/vm.m_addpkg",
    value: { creator: owner, package: { name: "home", path, files }, send: "", max_deposit: "" },
  });
  msgs.push(openPage(owner, settings));
  return msgs;
}

export function openPage(owner: string, s: PageSettings): AdenaMessage {
  return hubCall(owner, "OpenPage", [s.unit, String(s.priceUgnot), s.thanks, String(s.listed)]);
}

export function publish(owner: string, home: string, c: HomeContent): AdenaMessage {
  return call(owner, home, "Publish", [c.name, c.bio, c.avatar, c.theme, c.links]);
}

export function tip(fan: string, page: string, ugnot: number, message: string): AdenaMessage {
  return hubCall(fan, "Tip", [page, message], ugnot);
}

export function pledge(fan: string, page: string, ugnot: number, message: string): AdenaMessage {
  return hubCall(fan, "Pledge", [page, message], ugnot);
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

export function setWishes(owner: string, wishes: { name: string; icon: string; costUgnot: number }[]): AdenaMessage {
  return hubCall(owner, "SetWishes", [wishes.map((w) => `${w.name}\t${w.icon}\t${w.costUgnot}`).join("\n")]);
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

export function setPaidLink(owner: string, id: string, label: string, priceUgnot: number, secretHash: string): AdenaMessage {
  return hubCall(owner, "SetPaidLink", [id, label, String(priceUgnot), secretHash]);
}

export function removePaidLink(owner: string, id: string): AdenaMessage {
  return hubCall(owner, "RemovePaidLink", [id]);
}

export function unlock(fan: string, page: string, id: string, priceUgnot: number): AdenaMessage {
  return hubCall(fan, "Unlock", [page, id], priceUgnot);
}
