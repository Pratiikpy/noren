import Link from "next/link";

import { config, isTestnet, webPath } from "@/lib/config";

import { Ext } from "./Ext";
import { Koban } from "./Koban";
import { MotionToggle } from "./MotionToggle";

export function Footer() {
  return (
    <footer className="ft">
      <div className="in">
        <div className="ftop">
          <div>
            <Link className="brand" href="/"><span className="cat"><Koban face="happy" /></span>Noren<small lang="ja">暖簾</small></Link>
            <p className="tag">Little pages on gno.land. Your page, your address, your fans.</p>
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
            <Ext href="https://docs.gno.land">Docs</Ext>
            <Ext href="https://adena.app">Adena wallet</Ext>
            <Ext href={`${config.gnowebUrl}${webPath(config.hubPath)}`}>The Noren hub</Ext>
            {isTestnet() && <Ext href={config.faucetUrl}>Testnet faucet (free test GNOT)</Ext>}
            <Ext href="https://discord.gg/gnoland">Discord</Ext>
          </div>
        </div>
        <div className="fbot">
          <span>© 2026 Noren <span lang="ja">暖簾</span> · running on {config.chainId === "onyx-1" ? "the gno.land testnet: GNOT here is test money, and the network can be reset" : config.chainId}</span>
          <MotionToggle />
        </div>
      </div>
    </footer>
  );
}
