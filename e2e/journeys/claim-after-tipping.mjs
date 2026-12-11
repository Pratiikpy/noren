// J11 Claim after tipping, flowing into J1 Claim a page, with a brand-new
// wallet that has no page and no name, imported into Adena for this run and
// named by NOREN_E2E_NEW_ACCOUNT (its Adena label) and NOREN_E2E_NEW_ADDRESS.
//   J11: it tips Fan Test; the done sheet says the seal is waiting and offers
//        "Open my page"; that leads to the editor with this wallet connected.
//   J1:  a reserved name prefix and a taken name are refused before Adena; a
//        free nym- name is checked; one Adena window registers the name,
//        deploys the home realm and opens the hub page; the page goes live.
// Truth: the name registry, the home realm, hub v3, and the new page showing
// the Fan Test seal.
import { browser, checks, evalHub, render, sleep, switchTo, until, APP } from '../lib.mjs';

const ME = process.env.NOREN_E2E_NEW_ADDRESS;
const ACCOUNT = process.env.NOREN_E2E_NEW_ACCOUNT;
if (!ME || !ACCOUNT) {
  console.error('Set NOREN_E2E_NEW_ADDRESS and NOREN_E2E_NEW_ACCOUNT to a funded wallet with no page, imported into Adena.');
  process.exit(2);
}
const FAN_TEST = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const STEM = 'journeyfour';
const DIGITS = String(100 + (Date.now() % 900));
const NAME = `nym-${STEM}${DIGITS}`;
await switchTo(ACCOUNT);
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();

// J11: the tip. An earlier run that already made this wallet a supporter
// (and passed these checks) leaves it short of GNOT for a second tip and a
// claim, so the tip is then skipped and the journey goes on to the editor.
let p;
if ((await evalHub(`IsSupporter("${FAN_TEST}", "${ME}")`)).includes('true')) {
  console.log('      this wallet already tipped Fan Test in an earlier run; going to the editor');
  p = await open(`${APP}/make`);
} else {
  p = await open(`${APP}/nym-norenfan001`);
  await p.getByRole('button', { name: /Buy .* matcha/ }).first().click();
  // A wallet that has not connected to Noren yet (or whose Adena is locked) is
  // asked to connect inside the sheet, as the "not connected" state says.
  await until(() => p.locator('.sheet').innerText(), (t) => /Connect Adena|×1/.test(t), 30000);
  if (/Connect Adena/.test(await p.locator('.sheet').innerText())) {
    check(true, 'a wallet that is not connected is asked to connect inside the sheet');
    await p.locator('.sheet').getByRole('button', { name: /Connect Adena/ }).click();
    await approve(['Connect', 'Approve', 'Unlock']).catch(() => undefined);
  }
  await p.waitForSelector('.amts', { timeout: 60000 });
  await p.locator('.amts button').first().click();
  await p.locator('input[aria-label="Public message"]').fill('First tip from a brand-new wallet');
  await p.locator('.sheet .go').click();
  await approve('Approve');
  await p.waitForSelector('.done', { timeout: 120000 });
  // The seal line fills in once the chain says whether this wallet has a page.
  const doneText = await until(() => p.locator('.sheet').innerText(), (t) => /Your seal is waiting|seal is on your page|shows on your own/.test(t), 60000);
  check(/Your seal is waiting/.test(doneText) && /Open my page/.test(doneText), 'a fan with no page is told the seal is waiting', doneText.match(/Your seal is waiting[^\n]*/)?.[0] ?? '');
  await shot(p, 'j11-1-seal-waiting');
  check((await until(() => evalHub(`IsSupporter("${FAN_TEST}", "${ME}")`), (v) => v.includes('true'))).includes('true'), 'the hub records the new wallet as a supporter');
  await p.locator('.sheet').getByRole('link', { name: 'Open my page' }).click();
  await p.waitForURL(/\/make/, { timeout: 30000 });
}
await p.getByRole('heading', { name: 'Open your page' }).waitFor({ timeout: 60000 });
// The editor reads this wallet's name and pages after it connects: wait for that before typing.
await until(() => text(p), (t) => /Connected as/.test(t), 30000);
await sleep(3000);
check(new RegExp(`Connected as[^a-z0-9]+${ME.slice(0, 6)}`).test(await text(p)), 'the editor opens with this wallet connected');

// J1: the name.
const stem = p.locator('input.stem');
const dig = p.locator('input.dig');
await stem.fill('gnomehome');
await dig.fill('001');
await sleep(800);
check(/reserved|can.t start/i.test(await text(p)), 'a reserved prefix is refused', (await text(p)).match(/[^|]*(reserved|can.t start)[^|]*/i)?.[0] ?? '');
await stem.fill('norenfan');
await dig.fill('001');
const taken = await until(() => p.locator('.namestate').innerText(), (t) => /is taken/.test(t), 45000);
check(/nym-norenfan001 is taken/.test(taken), 'a taken name is refused');
await stem.fill(STEM);
await dig.fill(DIGITS);
const free = await until(() => p.locator('.namestate').innerText(), (t) => new RegExp(`${NAME} is free`).test(t), 45000);
check(new RegExp(`${NAME} is free`).test(free), 'a free name is checked on chain', NAME);
await p.getByLabel('Display name').fill('Journey Four');
await p.getByLabel('Bio').fill('A page opened right after a first tip.');
await sleep(800);
await shot(p, 'j1-1-editor');
await p.getByRole('button', { name: 'Open my page' }).click();
// Adena may first ask to connect this wallet to the site again; then it shows the transaction.
let shown = await approve(['Connect', 'Approve']);
if (/Connect to Noren/.test(shown)) shown = await approve('Approve');
check(/Register|register/.test(shown) && /AddPackage/.test(shown) && /OpenPage/.test(shown), 'one Adena window holds the name, the home realm and the hub page', shown.slice(0, 240));
await p.waitForSelector('text=できた! Done!', { timeout: 300000 }).catch(async (e) => { await shot(p, 'j1-stuck'); console.log('STUCK:', (await text(p)).slice(0, 1500)); throw e; });
await shot(p, 'j1-2-done');

const HOME = `gno.land/r/${NAME}/home`;
// The hub's AddressOf reads gno.land's name registry, as the app does.
const owner = await until(() => evalHub(`AddressOf("${NAME}")`), (v) => v.includes(ME), 90000).catch((e) => String(e));
check(String(owner).includes(ME), 'the name is registered to this wallet', String(owner).slice(0, 120));
const fields = await until(() => evalHub('pg.Fields()', HOME).catch(() => ''), (v) => v.includes('Journey Four'), 120000);
check(fields.includes('Journey Four'), 'the home realm holds the page', fields.slice(0, 100).replace(/\n/g, ' '));
check((await evalHub(`HasPage("${ME}")`)).includes('true'), 'the page is open on hub v3');
const gw = await render(HOME);
check(gw.includes('Journey Four') && /nym-norenfan001|Fan Test|応援/.test(gw), 'gnoweb shows the page with the Fan Test seal');
p = await open(`${APP}/${NAME}`);
await p.waitForSelector('.pubcard', { timeout: 60000 });
check(/Supporter seals/.test(await text(p)) && /norenfan/.test(await text(p)), 'the new page shows the seal for the page it supported');
await shot(p, 'j11-2-seal-shown');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
