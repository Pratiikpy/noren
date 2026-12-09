"use client";

import { useCallback, useEffect, useState } from "react";

import { account as readAccount, connect as connectAdena, hasAdena, WalletError, type Account } from "./adena";

/** How long to wait for the Adena extension to inject itself. */
const ADENA_WAIT_MS = 4000;
import { config } from "./config";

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

// Adena tells the page when the person switches account or network in the
// extension (window.adena.On, "changedAccount" / "changedNetwork"). It has no
// way to unsubscribe, so the page subscribes once and every mounted hook that
// is connected re-reads the account.
const onWalletChange = new Set<() => void>();
let subscribed = false;

function subscribeOnce() {
  const on = (window.adena as { On?: (event: string, cb: () => void) => unknown } | undefined)?.On;
  if (subscribed || typeof on !== "function") return;
  subscribed = true;
  const notify = () => onWalletChange.forEach((f) => f());
  on.call(window.adena, "changedAccount", notify);
  on.call(window.adena, "changedNetwork", notify);
}

/**
 * The Adena connection as the page sees it. It reconnects silently when the
 * person connected before, and never opens Adena on its own otherwise.
 */
export function useWallet() {
  const [state, setState] = useState<WalletState>({ status: "checking" });

  const refresh = useCallback(async () => {
    if (!hasAdena()) {
      setState({ status: "missing" });
      return null;
    }
    try {
      const acc = await readAccount();
      setState({ status: "connected", account: acc, rightNetwork: acc.chainId === config.chainId });
      return acc;
    } catch {
      setState({ status: "disconnected" });
      return null;
    }
  }, []);

  useEffect(() => {
    // Adena injects window.adena after the page loads, sometimes seconds
    // later on a busy machine, so look for it for a while before saying no.
    const started = Date.now();
    let t: ReturnType<typeof setTimeout>;
    const look = () => {
      if (hasAdena()) {
        if (remembered()) void refresh();
        else setState({ status: "disconnected" });
      } else if (Date.now() - started < ADENA_WAIT_MS) {
        t = setTimeout(look, 200);
      } else {
        setState({ status: "missing" });
      }
    };
    t = setTimeout(look, 100);
    return () => clearTimeout(t);
  }, [refresh]);

  // Follow account and network switches made in Adena while the page is open.
  const connected = state.status === "connected";
  useEffect(() => {
    if (!connected) return;
    subscribeOnce();
    const f = () => void refresh();
    onWalletChange.add(f);
    return () => {
      onWalletChange.delete(f);
    };
  }, [connected, refresh]);

  const connect = useCallback(async () => {
    if (!hasAdena()) {
      setState({ status: "missing" });
      throw new WalletError("missing", "Adena isn't installed in this browser.");
    }
    const acc = await connectAdena();
    remember(true);
    setState({ status: "connected", account: acc, rightNetwork: acc.chainId === config.chainId });
    return acc;
  }, []);

  const disconnect = useCallback(() => {
    remember(false);
    setState({ status: "disconnected" });
  }, []);

  return { state, connect, refresh, disconnect };
}
