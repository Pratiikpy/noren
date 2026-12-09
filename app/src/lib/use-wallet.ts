"use client";

import { useCallback, useEffect, useState } from "react";

import { account as readAccount, connect as connectAdena, hasAdena, WalletError, type Account } from "./adena";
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
    // Adena injects window.adena shortly after load.
    const t = setTimeout(() => {
      if (!hasAdena()) setState({ status: "missing" });
      else if (remembered()) void refresh();
      else setState({ status: "disconnected" });
    }, 300);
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
