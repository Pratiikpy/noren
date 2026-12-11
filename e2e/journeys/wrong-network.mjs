// A10, wrong network: with Adena on another chain (Local), a tip on the app
// makes the app ask Adena to switch to Onyx. Rejecting says "Switch to Onyx
// to continue" and sends nothing; accepting switches and goes on to the
// transaction (cancelled there, so nothing moves).
import { chromium } from 'playwright';
import { adenaPopup, balance, browser, checks, sleep, until, APP, CDP, PASSWORD } from '../lib.mjs';

const ME = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey'; // Account 1
async function setNetwork(name) {
  const b = await chromium.connectOverCDP(CDP);
  const c = b.contexts()[0];
  const EXT = await adenaPopup(c);
  const w = await c.newPage();
  await w.goto(`${EXT}#/wallet`);
  await w.waitForTimeout(2500);
  if (await w.locator('input[type=password]').count()) { await w.locator('input[type=password]').fill(PASSWORD); await w.keyboard.press('Enter'); await w.waitForTimeout(3000); }
  await w.goto(`${EXT}#/settings/change-network`);
  await w.waitForTimeout(2000);
  await w.getByText(name, { exact: true }).first().click();
  await w.waitForTimeout(2500);
  const now = (await w.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 80);
  await w.close();
  await b.close();
  return now;
}

console.log('      Adena:', await setNetwork('Local'));
const { open, ctx, shot, approve, errors, close } = await browser();
const { check, done } = checks();
const before = await balance(ME);
let p = await open(`${APP}/nym-noren001`);
await p.getByRole('button', { name: /Buy .* matcha/ }).first().click();
await until(() => p.locator('.sheet').innerText(), (t) => /×1|Connect Adena/.test(t), 30000);
if (/Connect Adena/.test(await p.locator('.sheet').innerText())) {
  await p.locator('.sheet').getByRole('button', { name: /Connect Adena/ }).click();
  await approve(['Connect', 'Approve', 'Unlock']).catch(() => undefined);
}
await p.waitForSelector('.sheet .amts', { timeout: 60000 });
await p.locator('.sheet .amts button').first().click();
await p.locator('.sheet .go').click();
// Adena's network-switch request: reject it.
const asked = await approve(['Cancel', 'Reject']).catch((e) => `no window: ${e.message}`);
check(/Onyx|network/i.test(asked), 'the app asks Adena to switch to Onyx', asked.slice(0, 160));
await until(() => p.locator('.sheet').innerText(), (t) => /to continue/i.test(t), 60000);
const said = (await p.locator('.sheet').innerText()).split('\n').find((l) => /to continue/i.test(l)) ?? '';
check(/Switch Adena to .*Onyx.* to continue/i.test(said), 'rejecting says to switch to Onyx, and nothing is sent', said);
await shot(p, 'a10-3-wrong-network');

// Accept the switch this time; cancel at the transaction itself.
await p.locator('.sheet .go').click();
const switched = await approve(['Switch', 'Approve', 'Confirm']).catch((e) => `no window: ${e.message}`);
check(!/no window/.test(switched), 'accepting the switch moves Adena to Onyx', switched.slice(0, 120));
const tx = await approve(['Cancel', 'Reject']).catch((e) => `no window: ${e.message}`);
check(/Tip/.test(tx), 'then Adena shows the Tip on Onyx (cancelled here)', tx.slice(0, 120));
await sleep(3000);
check((await balance(ME)) === before, 'nothing moved', String(before));
void ctx;
check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
console.log('      Adena:', await setNetwork('Onyx'));
process.exit(done() ? 1 : 0);
