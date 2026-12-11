// J7 Hang an ema and J8 React, on Fan Test's page.
//   J7: an empty wish is refused before Adena; Account 3 hangs a wish; it is
//       on the wall from the chain; the owner (Account 1) pins it, hides and
//       shows it, closes the wall to non-supporters and opens it again.
//   J8: Account 3 reacts with sakura once; the count rises from the chain and
//       the button reads as pressed; a second tap is refused without Adena.
import { browser, checks, evalHub, render, sleep, until, APP, switchTo } from '../lib.mjs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const as = (acc) => switchTo(acc);
const { open, shot, approve, text, errors, ctx, close } = await browser();
const { check, done } = checks();
const WISH = `Good luck with the zine ${Date.now().toString(36).slice(-4)}`;
const toast = async (p) => (await p.locator('[role=status], .toast').allInnerTexts()).join(' ');
const noPrompt = () => !ctx.pages().some((x) => x.url().includes('approve'));

// J7: a fan hangs a wish.
await as('Account 3');
let p = await open(`${APP}/nym-norenfan001`);
await p.locator('input[name=wish]').waitFor({ timeout: 30000 });
await p.locator('input[name=wish]').fill('   ');
await p.getByRole('button', { name: 'Hang' }).click();
await sleep(1500);
check(/Write a short wish first/.test(await text(p)) && noPrompt(), 'an empty wish is refused before Adena', (await toast(p)).slice(0, 120));
await p.locator('input[name=wish]').fill(WISH);
await p.getByRole('button', { name: 'Hang' }).click();
await approve('Approve');
const wall = await until(() => evalHub(`Ema("${PAGE}", 20)`), (v) => v.includes(WISH), 90000);
check(wall.includes(WISH), 'the wish is on the hub\'s wall');
const id = Number(new RegExp(`\\((\\d+) int\\),\\("g15j72[a-z0-9]+" string\\),\\("${WISH}" string\\)`).exec(wall)?.[1] ?? NaN);
check(Number.isFinite(id), 'it has a wish number', String(id));
p = await open(`${APP}/nym-norenfan001`);
await p.waitForSelector(`text=${WISH}`, { timeout: 30000 });
check(true, 'the page shows it, read from the chain');
await shot(p, 'j7-1-hung');

// J8: the same fan reacts, with a kind this wallet has not used on this page.
const KINDS = ['sakura', 'sparkle', 'matcha', 'party'];
const counts = (v) => (/slice\[\((\d+) int\),\((\d+) int\),\((\d+) int\),\((\d+) int\)\] \[\]int/.exec(v) ?? []).slice(1).map(Number);
await until(async () => p.getByRole('button', { name: /React with sakura/ }).getAttribute('aria-pressed'), (v) => v !== null, 15000);
await sleep(2500); // the page reads this wallet's reactions after it connects
let kind = '';
for (const k of KINDS) if ((await p.getByRole('button', { name: new RegExp(`React with ${k}`) }).getAttribute('aria-pressed')) !== 'true') { kind = k; break; }
check(!!kind, 'this wallet still has a reaction to give', kind || 'all four used');
const i = KINDS.indexOf(kind);
const before = counts(await evalHub(`GetPage("${PAGE}")`))[i];
await p.getByRole('button', { name: new RegExp(`React with ${kind}`) }).click();
await approve('Approve');
const after = await until(async () => counts(await evalHub(`GetPage("${PAGE}")`))[i], (n) => n === before + 1, 90000);
check(after === before + 1, `the ${kind} count rose by one on chain`, `${before} -> ${after}`);
p = await open(`${APP}/nym-norenfan001`);
const btn = p.getByRole('button', { name: new RegExp(`React with ${kind}`) });
await until(async () => btn.getAttribute('aria-pressed'), (v) => v === 'true', 30000);
check((await btn.getAttribute('aria-pressed')) === 'true', 'the button reads as pressed for this wallet');
await btn.click();
await sleep(1500);
check(/already reacted/.test(await text(p)) && noPrompt(), 'a second reaction is refused without opening Adena', (await toast(p)).slice(0, 120));
await shot(p, 'j8-1-reacted');

// J7: the owner moderates.
await as('Account 1');
p = await open(`${APP}/nym-norenfan001`);
await p.waitForSelector(`text=${WISH}`, { timeout: 30000 });
const row = p.locator('.ema', { hasText: WISH });
await row.getByRole('button', { name: 'Pin' }).click();
await approve('Approve');
const pinnedRe = new RegExp(`"${WISH}" string\\),\\(\\d+ int64\\),\\(false bool\\),\\(true bool\\)`);
check(pinnedRe.test(await until(() => evalHub(`Ema("${PAGE}", 20)`), (v) => pinnedRe.test(v), 90000)), 'the owner pinned it');
p = await open(`${APP}/nym-norenfan001`);
await p.locator('.ema', { hasText: WISH }).getByRole('button', { name: 'Hide' }).click();
await approve('Approve');
const hidden = await until(() => evalHub(`Ema("${PAGE}", 20)`), (v) => new RegExp(`"${WISH}" string\\),\\(\\d+ int64\\),\\(true bool\\)`).test(v), 90000);
check(new RegExp(`"${WISH}" string\\),\\(\\d+ int64\\),\\(true bool\\)`).test(hidden), 'the owner hid it');
p = await open(`${APP}/nym-norenfan001`);
await p.waitForSelector('.ema.hid', { timeout: 30000 });
check((await p.locator('.ema.hid').innerText()).includes('hidden from visitors'), 'the owner sees it marked hidden');
await shot(p, 'j7-2-hidden-owner');
await p.locator('.ema', { hasText: WISH }).getByRole('button', { name: 'Show' }).click();
await approve('Approve');
await until(() => evalHub(`Ema("${PAGE}", 20)`), (v) => new RegExp(`"${WISH}" string\\),\\(\\d+ int64\\),\\(false bool\\)`).test(v), 90000);
p = await open(`${APP}/nym-norenfan001`);
await p.locator('.wallset input').click(); // a controlled switch: it changes once the chain says so
await approve('Approve');
const NOTE = "Only this page's supporters can hang wishes here.";
const closed = await until(() => render('gno.land/r/nym-noren001/hub/v6', `page/${PAGE}`), (v) => v.includes(NOTE), 90000);
p = await open(`${APP}/nym-norenfan001`);
check(closed.includes(NOTE) && (await p.locator('.wallset input').isChecked()), 'the owner closed the wall to non-supporters (gnoweb says so, the switch reads on)');
await shot(p, 'j7-3-wall-closed');
await p.locator('.wallset input').click();
await approve('Approve');
p = await open(`${APP}/nym-norenfan001`);
await until(async () => p.reload().then(() => sleep(2500)).then(() => p.locator('.wallset input').isChecked()), (v) => v === false, 90000);
check(!(await p.locator('.wallset input').isChecked()), 'and opened it again');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
