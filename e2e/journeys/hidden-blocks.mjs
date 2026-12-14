// ADR-34 live on onyx: Account 1 (nym-norenfan001) hides blocks from the
// editor's first step. The first publish moves the home onto the template
// with blocks/v0 (an upgrade); the second only changes the list (SetBlocks).
// Each is read back from the home realm, gnoweb and the app.
import { browser, checks, evalHub, render, sleep, switchTo, until, APP } from '../lib.mjs';

const HOME = 'gno.land/r/nym-norenfan001/home';
await switchTo('Account 1');
const { open, shot, approve, errors, close } = await browser();
const { check, done } = checks();
const panel = (p) => p.locator('.panel').first().innerText();

async function editor() {
  const p = await open(`${APP}/make`, { fresh: true });
  await until(() => panel(p), (t) => /Publish your changes|Connect now/.test(t), 90000);
  if (/Connect now/.test(await panel(p))) {
    await p.getByRole('button', { name: 'Connect now' }).click();
    await approve(['Connect', 'Approve', 'Unlock']).catch(() => undefined);
  }
  await until(() => p.locator('#mk-links .li').count(), (n) => n >= 2, 90000);
  await sleep(2000);
  const dismiss = p.getByRole('button', { name: 'Discard' });
  if (await dismiss.count()) await dismiss.click();
  await p.locator('#mk-type summary').click();
  return p;
}
const sw = (p, name) => p.locator('#mk-type').getByRole('switch', { name });
/** Sets a block to shown or hidden, whatever it was (aria-checked = shown). */
async function setShown(p, name, shown) {
  const el = sw(p, name);
  if ((await el.getAttribute('aria-checked')) !== String(shown)) await el.click();
  await sleep(300);
}

// 1. Hide reactions and the ema wall (from whatever the last run left).
let p = await editor();
await setShown(p, 'Reactions', false);
await setShown(p, 'Ema wall', false);
await sleep(500);
check(!/Ema wall/.test(await p.locator('.pg').first().innerText()), 'the preview drops the ema wall at once');
await shot(p, 'jv5-1-editor');
await p.getByRole('button', { name: 'Publish changes' }).click();
let adena = await approve('Approve');
// A page on an older template is moved (AddPackage); a current one only changes its list.
check(/AddPackage|SetBlocks/.test(adena), 'the publish carries the hidden list (a move or SetBlocks)', adena.replace(/\n/g, ' ').slice(0, 160));
await p.waitForSelector('text=できた! Done!', { timeout: 300000 });
let hide = await until(() => evalHub('hide', HOME).catch(() => ''), (t) => t.includes('"reacts,ema"'), 180000);
check(hide.includes('"reacts,ema"'), 'the home realm stores the hidden list', hide.trim());
let gw = await render(HOME);
check(!gw.includes('Ema wall') && !gw.includes('func=React'), 'gnoweb hides the ema wall and reactions');
check(gw.includes('Wishlist') && gw.includes('Recent supporters'), 'gnoweb keeps the other blocks');

// 2. Show reactions again: only the list changes (SetBlocks).
p = await editor();
await setShown(p, 'Reactions', true);
await p.getByRole('button', { name: 'Publish changes' }).click();
adena = await approve('Approve');
check(/SetBlocks/.test(adena) && !/AddPackage/.test(adena), 'the second publish only changes the list', adena.replace(/\n/g, ' ').slice(0, 160));
await p.waitForSelector('text=できた! Done!', { timeout: 300000 });
hide = await until(() => evalHub('hide', HOME), (t) => t.includes('"ema"') && !t.includes('reacts'), 120000);
gw = await render(HOME);
check(!gw.includes('Ema wall') && gw.includes('func=React'), 'gnoweb shows reactions again, the ema wall still hidden');

const pub = await open(`${APP}/nym-norenfan001`, { fresh: true });
await pub.waitForSelector('.pg .reacts', { timeout: 90000 });
const txt = await pub.locator('.pg').first().innerText();
check(!/Ema wall/.test(txt) && /Wishlist/.test(txt), 'the app page matches: reactions, no ema wall');

// 3. Show every block again, so the page is back as it was for the next test.
p = await editor();
await setShown(p, 'Ema wall', true);
await p.getByRole('button', { name: 'Publish changes' }).click();
adena = await approve('Approve');
await p.waitForSelector('text=できた! Done!', { timeout: 300000 });
hide = await until(() => evalHub('hide', HOME), (t) => t.includes('""'), 120000);
gw = await render(HOME);
check(gw.includes('Ema wall') && gw.includes('func=React'), 'showing the ema wall again brings it back on gnoweb');
// The earlier tab closed with the editor; the page is opened again for its picture.
const last = await open(`${APP}/nym-norenfan001`, { fresh: true });
await last.waitForSelector('.pg .reacts', { timeout: 90000 });
await shot(last, 'jv5-2-page');
check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
