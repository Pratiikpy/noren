// Makes an Adena account active by its name: node switch.mjs "Account 1".
// Opens its own Adena page and closes only that one, so it never disturbs a
// page a running journey holds; a hard limit ends it if Adena hangs.
import { chromium } from 'playwright';

setTimeout(() => { console.error('switch: timed out'); process.exit(2); }, 60000).unref();
const PASSWORD = process.env.NOREN_E2E_PASSWORD;
if (!PASSWORD) throw new Error('Set NOREN_E2E_PASSWORD (README.md).');
const b = await chromium.connectOverCDP(process.env.NOREN_E2E_CDP || 'http://127.0.0.1:9333');
const c = b.contexts()[0];
let sw = c.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
if (!sw) sw = await c.waitForEvent('serviceworker', { timeout: 20000 });
const EXT = `chrome-extension://${sw.url().split('/')[2]}/popup.html`;
const w = await c.newPage();
await w.goto(`${EXT}#/wallet/accounts`, { waitUntil: 'commit' });
await w.waitForTimeout(3500);
if (await w.locator('input[type=password]').count()) {
  await w.locator('input[type=password]').fill(PASSWORD);
  await w.keyboard.press('Enter');
  await w.waitForTimeout(3000);
  await w.goto(`${EXT}#/wallet/accounts`, { waitUntil: 'commit' });
  await w.waitForTimeout(3500);
}
await w.getByText(process.argv[2], { exact: true }).last().click({ timeout: 20000 });
await w.waitForTimeout(2500);
console.log((await w.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 60));
await w.close();
process.exit(0);
