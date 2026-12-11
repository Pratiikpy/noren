"use client";

import { useEffect, useSyncExternalStore } from "react";

import { account as readAccount, connect as connectAdena, hasAdena, WalletError, type Account } from "./adena";
import { config } from "./config";

/** How long to wait for the Adena extension to inject itself. */
const ADENA_WAIT_MS = 4000;

export type WalletState =
  | { status: "checking" }
  | { status: "missing" }
  | { status: "disconnected" }
  | { status: "connected"; account: Account; rightNetwork: boolean };

const STORAGE_KEY = "noren.connected";

function remembered(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, "1");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be unavailable (private windows); the wallet still works */
  }
}

// One wallet state for the whole page. Every component that uses the wallet
// reads the same state, so connecting in one place (a sheet, the editor's
// button) or switching account in Adena is seen everywhere at once.
const CHECKING: WalletState = { status: "checking" };
let shared: WalletState = CHECKING;
const listeners = new Set<() => void>();

function set(next: WalletState) {
  shared = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const connectedState = (acc: Account): WalletState => ({ status: "connected", account: acc, rightNetwork: acc.chainId === config.chainId });

async function refresh(): Promise<Account | null> {
  if (!hasAdena()) {
    set({ status: "missing" });
    return null;
  }
  try {
    const acc = await readAccount();
    set(connectedState(acc));
    watchAdena();
    return acc;
  } catch {
    set({ status: "disconnected" });
    return null;
  }
}

// Adena tells the page when the person switches account or network in the
// extension (window.adena.On, "changedAccount" / "changedNetwork"). It has no
// way to unsubscribe, so the page subscribes once.
let watching = false;
function watchAdena() {
  const on = (window.adena as { On?: (event: string, cb: () => void) => unknown } | undefined)?.On;
  if (watching || typeof on !== "function") return;
  watching = true;
  const changed = () => {
    if (shared.status === "connected") void refresh();
  };
  on.call(window.adena, "changedAccount", changed);
  on.call(window.adena, "changedNetwork", changed);
}

// Adena injects window.adena after the page loads, sometimes seconds later on
// a busy machine, so look for it for a while before saying no. Once per page.
let looking = false;
function lookForAdena() {
  if (looking) return;
  looking = true;
  const started = Date.now();
  const look = () => {
    if (hasAdena()) {
      if (remembered()) void refresh();
      else set({ status: "disconnected" });
    } else if (Date.now() - started < ADENA_WAIT_MS) {
      setTimeout(look, 200);
    } else {
      set({ status: "missing" });
    }
  };
  setTimeout(look, 100);
}

async function connect(): Promise<Account> {
  if (!hasAdena()) {
    set({ status: "missing" });
    throw new WalletError("missing", "Adena isn't installed in this browser.");
  }
  const acc = await connectAdena();
  remember(true);
  set(connectedState(acc));
  watchAdena();
  return acc;
}

function disconnect() {
  remember(false);
  set({ status: "disconnected" });
}

/**
 * The Adena connection as the page sees it. It reconnects silently when the
 * person connected before, and never opens Adena on its own otherwise.
 */
export function useWallet() {
  const state = useSyncExternalStore(subscribe, () => shared, () => CHECKING);
  useEffect(lookForAdena, []);
  return { state, connect, refresh, disconnect };
}
