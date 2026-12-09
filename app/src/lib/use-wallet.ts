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
