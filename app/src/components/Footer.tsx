import Link from "next/link";

import { config } from "@/lib/config";

import { Koban } from "./Koban";

export function Footer() {
  return (
    <footer className="ft">
      <div className="in">
        <div className="ftop">
          <div>
            <Link className="brand" href="/"><span className="cat"><Koban face="happy" /></span>Noren<small>暖簾</small></Link>
            <p className="tag">Little pages on gno.land. Your page, your namespace, your fans.</p>
          </div>
          <div>
            <h2>Product</h2>
            <Link href="/#l-blocks">Blocks</Link>
            <Link href="/#l-templates">Templates</Link>
            <Link href="/#l-pricing">Pricing</Link>
            <Link href="/studio">Studio</Link>
            <Link href="/discover">Discover</Link>
          </div>
          <div>
            <h2>Learn</h2>
            <Link href="/#l-how">How it works</Link>
            <Link href="/#l-gno">Why it stays yours</Link>
            <Link href="/#l-faq">FAQ</Link>
          </div>
          <div>
            <h2>gno.land</h2>
            <a href="https://docs.gno.land" target="_blank" rel="noopener noreferrer">Docs ↗</a>
            <a href="https://adena.app" target="_blank" rel="noopener noreferrer">Adena wallet ↗</a>
            <a href={`${config.gnowebUrl}${"/r/nym-noren001/hub/v2"}`} target="_blank" rel="noopener noreferrer">The Noren hub ↗</a>
            <a href={config.faucetUrl} target="_blank" rel="noopener noreferrer">Testnet faucet ↗</a>
            <a href="https://discord.gg/gnoland" target="_blank" rel="noopener noreferrer">Discord ↗</a>
          </div>
        </div>
        <div className="fbot">
          <span>© 2026 Noren 暖簾 · running on {config.chainId === "onyx-1" ? "the gno.land testnet" : config.chainId}</span>
          <span>Made with care on gno.land</span>
        </div>
      </div>
    </footer>
  );
}
