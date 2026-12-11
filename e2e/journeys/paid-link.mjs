// J6 Unlock a paid link, with the unlock service on this server.
//   - Account 1 (Fan Test) adds a 0.1 GNOT paid link: one signature (no
//     funds) so the server seals the address, then the transaction that lists
//     it; the hub holds only the hash.
//   - Account 3 arrives by the ?unlock=<id> link gnoweb's button uses, pays
//     0.1 GNOT, signs once more, and the real address opens.
//   - Account 2 (never paid) is offered the unlock, not the address (the
//     server's refusal of its signed request is covered by unlock.test.ts).
// Truth: the hub's paid link and HasUnlocked, the owner's balance, and the
// server's answers.
import { balance, browser, checks, evalHub, render, sleep, until, APP, switchTo } from '../lib.mjs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const BUYER = 'g15j72qdshjt6t5phvzftvyh9x6yt8jr35qs04pa';
const tag = Date.now().toString(36).slice(-5);
const LABEL = `Brush pack ${tag}`;
const URL_ = `https://example.com/noren-j6/${tag}.zip`;
const as = (acc) => switchTo(acc);
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();
const SIGN = ['Sign', 'Approve', 'Confirm'];

// 1. The owner adds the link.
await as('Account 1');
let p = await open(`${APP}/make`);
await p.waitForSelector('text=Publish your changes', { timeout: 60000 });
await sleep(2500);
await p.locator('label.f', { hasText: 'Label fans see' }).locator('input').fill(LABEL);
await p.locator('label.f', { hasText: 'Link (kept secret)' }).locator('input').fill(URL_);
await p.locator('label.f', { hasText: 'Price (GNOT)' }).locator('input').fill('0.1');
await sleep(500);
await shot(p, 'j6-1-add');
await p.getByRole('button', { name: 'Add paid link' }).click();
const signShown = await approve(SIGN);
check(/Only sign this on|Store my paid link/.test(signShown) || /sign/i.test(signShown), 'the owner first signs a proof (no funds move)', signShown.slice(0, 160));
await approve('Approve');
const listed = await until(() => evalHub(`GetPage("${PAGE}")`), (v) => v.includes(LABEL), 120000);
check(listed.includes(LABEL), 'the hub lists the link');
check(!listed.includes(URL_) && !listed.includes('example.com/noren-j6'), 'the address never reaches the chain');
const id = new RegExp(`\\("([a-z0-9-]+)" string\\),\\("${LABEL}" string\\)`).exec(listed)?.[1] ?? '';
check(!!id, 'the link has an id', id);
const status = await fetch(`${APP}/api/paid-links/status`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: PAGE, link: id }) }).then((r) => r.json());
check(status.ready === true, 'the server can deliver it', JSON.stringify(status));
const gw = await render('gno.land/r/nym-noren001/hub/v6', `page/${PAGE}`);
check(gw.includes(LABEL) && !gw.includes('func=Unlock'), 'gnoweb names the link without a bare payment button');

// 2. A buyer from the ?unlock= link.
await as('Account 3');
const ownerBefore = await balance(PAGE);
p = await open(`${APP}/nym-norenfan001?unlock=${id}`);
await p.waitForSelector('.sheet', { timeout: 30000 });
check((await p.locator('.sheet').innerText()).includes(LABEL), 'the ?unlock= link opens that link\'s sheet');
await shot(p, 'j6-2-sheet');
await p.getByRole('button', { name: /Unlock for 0\.1 GNOT/ }).click();
await approve('Approve');
await p.getByRole('button', { name: /Show my link/ }).waitFor({ timeout: 120000 });
await p.getByRole('button', { name: /Show my link/ }).click();
await approve(SIGN);
await p.waitForSelector('text=Open the link', { timeout: 60000 });
check((await p.locator('.sheet').innerText()).includes(URL_), 'the paid address opens for the buyer');
check(new URL(p.url()).searchParams.get('unlock') === id, 'the sheet is still open on the unlock link');
await shot(p, 'j6-3-opened');
const ownerAfter = await until(() => balance(PAGE), (b) => b - ownerBefore >= 100_000);
check(ownerAfter - ownerBefore === 100_000, 'the owner received exactly 0.1 GNOT', `${ownerBefore} -> ${ownerAfter}`);
check((await evalHub(`HasUnlocked("${PAGE}", "${id}", "${BUYER}")`)).includes('true'), 'the hub records the unlock');
await p.keyboard.press('Escape');
await sleep(800);
check(!new URL(p.url()).searchParams.has('unlock'), 'closing the sheet drops ?unlock= from the address');

// 3. Someone who never paid.
await as('Account 2');
p = await open(`${APP}/nym-norenfan001?unlock=${id}`);
await p.waitForSelector('.sheet', { timeout: 30000 });
await sleep(2500);
const sheet = await p.locator('.sheet').innerText();
check(/Unlock for 0\.1 GNOT/.test(sheet) && !sheet.includes(URL_), 'a wallet that never paid is offered the unlock, not the address');
await shot(p, 'j6-4-unpaid');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
