// Network settings. Every value can be overridden at build time so the same
// app runs against onyx, a local gnodev chain or, later, mainnet.

export type ChainConfig = {
  chainId: string;
  /** The RPC endpoint transactions and reads go to first. */
  rpcUrl: string;
  /** Every RPC endpoint reads may use, rpcUrl first (NEXT_PUBLIC_RPC_URLS, comma-separated). */
  rpcUrls: string[];
  gnowebUrl: string;
  hubPath: string;
  /** Which testnet hub generation the current hub follows (0: read it from the path). */
  hubGeneration: number;
  /** Earlier hub versions, newest first: pages there are carried to hubPath when their owner next publishes. */
  previousHubPaths: string[];
  nameRegistry: string;
  indexerUrl: string;
  faucetUrl: string;
  /** Average block time in seconds, used to turn goal days into block counts. */
  blockSeconds: number;
};

export const config: ChainConfig = {
  chainId: process.env.NEXT_PUBLIC_CHAIN_ID || "onyx-1",
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || "https://rpc.onyx.testnets.gno.land:443",
  rpcUrls: [
    ...new Set(
      [process.env.NEXT_PUBLIC_RPC_URL || "https://rpc.onyx.testnets.gno.land:443", ...(process.env.NEXT_PUBLIC_RPC_URLS ?? "").split(",")]
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ],
  gnowebUrl: process.env.NEXT_PUBLIC_GNOWEB_URL || "https://onyx.testnets.gno.land",
  hubPath: process.env.NEXT_PUBLIC_HUB_PATH || "gno.land/r/nym-noren001/hub/v6",
  // Which testnet hub's rules the current hub follows, when its path does not
  // say: mainnet's hub/v1 is testnet's hub/v6 without the carry from earlier
  // hubs, so it is generation 6. Unset means the number in the path.
  hubGeneration: Number(process.env.NEXT_PUBLIC_HUB_GENERATION) || 0,
  // Unset means the hubs before v3; set but empty means none (a fresh chain such as mainnet).
  previousHubPaths: (process.env.NEXT_PUBLIC_PREVIOUS_HUB_PATHS ?? "gno.land/r/nym-noren001/hub/v5,gno.land/r/nym-noren001/hub/v4,gno.land/r/nym-noren001/hub/v3,gno.land/r/nym-noren001/hub/v2").split(",").map((s) => s.trim()).filter(Boolean),
  nameRegistry: "gno.land/r/sys/namereg/v0",
  indexerUrl: process.env.INDEXER_URL || "https://indexer.onyx.testnets.gno.land/graphql/query",
  faucetUrl: "https://faucet.gno.land",
  blockSeconds: Number(process.env.NEXT_PUBLIC_BLOCK_SECONDS || "4.4"),
};

/**
 * The site's public origin, for sitemaps, canonical links and share cards. A
 * production build refuses to run without it (scripts/sync-template.mjs).
 */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || process.env.NOREN_SITE_ORIGIN || "http://localhost:3000").replace(/\/$/, "");
}

/** Whether this chain hands out free test GNOT (testnets and local chains do; mainnet does not). */
export function isTestnet(): boolean {
  return config.chainId !== "gnoland-1";
}

/** The gnoweb path of a realm, e.g. /r/nym-noren001/hub/v6. */
export function webPath(pkgPath: string): string {
  return pkgPath.replace(/^gno\.land/, "");
}

/** A transaction on GnoScan, for the chain this app runs on. */
export function txUrl(hash: string): string {
  const chain = config.chainId === "onyx-1" ? "onyx" : config.chainId;
  return `https://gnoscan.io/transactions/${hash}?chainId=${chain}`;
}
