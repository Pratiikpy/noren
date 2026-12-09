// Waits until a package is live, then prints the deployer's balance.
import { GnoJSONRPCProvider } from '@gnolang/gno-js-client';
const p = await GnoJSONRPCProvider.create('https://rpc.onyx.testnets.gno.land:443');
const [path, who] = process.argv.slice(2);
const s = Date.now();
while (Date.now() - s < 300000) {
  try { await p.getRenderOutput(path, ''); break; } catch { await new Promise(r => setTimeout(r, 5000)); }
}
await new Promise(r => setTimeout(r, 6000));
console.log(path, 'live after', Math.round((Date.now() - s) / 1000), 's; balance', await p.getBalance(who, 'ugnot'));
