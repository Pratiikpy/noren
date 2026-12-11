// J5 Wishlist. Account 1 (Fan Test) sets a two-item wishlist in
// the editor (a bad cost is refused before Adena); Account 2 tips 1 GNOT; the
// tips fill the items in order: the 1.5 GNOT item shows 1 of 1.5, the second
// shows 0. Truth: the hub's WishView, then the page and gnoweb.
import { browser, checks, evalHub, render, sleep, until, APP, switchTo } from '../lib.mjs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const HOME = 'gno.land/r/nym-norenfan001/home';
const as = (acc) => switchTo(acc);
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();
const tag = Date.now().toString(36).slice(-4);
const A = `Brushes ${tag}`;
const B = `Paper ${tag}`;

await as('Account 1');
let p = await open(`${APP}/make`);
await p.waitForSelector('text=Publish your changes', { timeout: 60000 });
await sleep(2500);
// Start from an empty list in the panel.
while (await p.locator('button[aria-label^="Remove wish"]').count()) await p.locator('button[aria-label^="Remove wish"]').first().click();
await p.getByRole('button', { name: 'Add a wish' }).click();
await p.locator('input[aria-label="Wish 1"]').fill(A);
await p.locator('input[aria-label="Cost of wish 1 in GNOT"]').fill('0.001');
await sleep(500);
check(/Wish 1: A wish costs at least 0\.01 GNOT/.test(await text(p)), 'a cost under the minimum is refused before Adena', (await text(p)).match(/Wish 1:[^|]*/)?.[0] ?? '');
check(await p.getByRole('button', { name: 'Save wishlist' }).isDisabled(), 'and Save is disabled');
await p.locator('input[aria-label="Cost of wish 1 in GNOT"]').fill('1.5');
await p.getByRole('button', { name: 'Add a wish' }).click();
await p.locator('input[aria-label="Wish 2"]').fill(B);
await p.locator('input[aria-label="Cost of wish 2 in GNOT"]').fill('2');
await sleep(500);
await shot(p, 'j5-1-wishlist-draft');
await p.getByRole('button', { name: 'Save wishlist' }).click();
await approve('Approve');
const saved = await until(() => evalHub(`GetPage("${PAGE}")`), (v) => v.includes(A) && v.includes(B), 90000);
check(saved.includes(A) && saved.includes(B), 'the hub holds the new wishlist');
check(new RegExp(`"${A}" string\\),\\("[a-z]+" string\\),\\(1500000 int64\\),\\(0 int64\\)`).test(saved.replace(/\s/g, ' ')), 'it starts at 0 of 1.5 GNOT');

await as('Account 2');
p = await open(`${APP}/nym-norenfan001`);
await p.getByRole('button', { name: /Buy .* matcha/ }).first().click();
await p.waitForSelector('.amts', { timeout: 30000 });
await p.locator('.amts button').first().click();
await p.locator('.sheet .go').click();
await approve('Approve');
await p.waitForSelector('.done', { timeout: 120000 });
const filled = await until(() => evalHub(`GetPage("${PAGE}")`), (v) => new RegExp(`"${A}" string\\),\\("[a-z]+" string\\),\\(1500000 int64\\),\\(1000000 int64\\)`).test(v.replace(/\s/g, ' ')), 90000);
check(new RegExp(`"${A}" string\\),\\("[a-z]+" string\\),\\(1500000 int64\\),\\(1000000 int64\\)`).test(filled.replace(/\s/g, ' ')), 'the 1 GNOT tip fills the first wish: 1 of 1.5 GNOT');
check(new RegExp(`"${B}" string\\),\\("[a-z]+" string\\),\\(2000000 int64\\),\\(0 int64\\)`).test(filled.replace(/\s/g, ' ')), 'the second wish waits: 0 of 2 GNOT');

p = await open(`${APP}/nym-norenfan001`);
await p.waitForSelector(`text=${A}`, { timeout: 30000 });
const pageText = await text(p);
check(pageText.includes(A) && /1 \/ 1\.5|1 of 1\.5/.test(pageText), 'the page shows the first wish at 1 of 1.5 GNOT', pageText.match(new RegExp(`${A}[^|]*\\|[^|]*`))?.[0] ?? '');
await shot(p, 'j5-2-page');
const gw = await render(HOME);
check(gw.includes(A) && gw.includes('1 / 1.5 GNOT'), 'gnoweb shows the same progress');
check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
