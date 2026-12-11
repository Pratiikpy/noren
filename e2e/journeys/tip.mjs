// J3 Tip. Account 2 tips Fan Test (nym-norenfan001):
//   - a rejected signature leaves nothing sent and says so;
//   - ×1 with a public message: the owner's balance rises by exactly 1 GNOT,
//     the hub records the support and the message, the sheet shows done;
// then Account 3 (about 1 GNOT) asks for ×3 and is stopped before Adena.
import { balance, browser, checks, evalHub, sleep, until, APP, switchTo } from '../lib.mjs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const FAN = 'g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av';
const MSG = `J3 tip ${Date.now().toString(36)}`;
const { open, shot, approve, text, errors, ctx, close } = await browser();
const { check, done } = checks();

async function openSheet() {
  const p = await open(`${APP}/nym-norenfan001`);
  await p.getByRole('button', { name: /Buy .* matcha/ }).first().click();
  await p.waitForSelector('.amts', { timeout: 30000 });
  return p;
}

// 1. Rejected in Adena.
await switchTo('Account 2');
let p = await openSheet();
await p.locator('.amts button').first().click();
await p.locator('.sheet .go').click();
await approve('Reject').catch(() => approve('Cancel'));
await p.waitForSelector('text=/Nothing was sent|cancelled|rejected/i', { timeout: 30000 });
check(/Nothing was sent/i.test(await text(p)), 'a rejected signature says nothing was sent', (await text(p)).match(/[^|]*(Nothing was sent|cancel|reject)[^|]*/i)?.[0] ?? '');
await shot(p, 'j3-1-rejected');

// 2. A real tip.
const before = await balance(PAGE);
const supportBefore = await evalHub(`Support("${PAGE}", "${FAN}")`);
p = await openSheet();
await p.locator('.amts button').first().click();
await p.locator('input[aria-label="Public message"]').fill(MSG);
await sleep(600);
const summary = await text(p);
check(/Send 1 GNOT/.test(summary), 'the button names the exact amount', summary.match(/Send [^|]*GNOT/)?.[0] ?? '');
await shot(p, 'j3-2-sheet');
await p.locator('.sheet .go').click();
const shown = await approve('Approve');
// Adena right-aligns its fields, so innerText reads them reversed; the screenshot shows them normally.
check(/Tip/.test(shown) && /1000000ugnot|tongu0000001/.test(shown), 'Adena shows the Tip call and the 1 GNOT before signing', shown.slice(0, 200));
await p.waitForSelector('.done', { timeout: 120000 });
await shot(p, 'j3-3-done');
const doneText = await p.locator('.done').innerText();
check(/1 GNOT sent straight to their wallet/.test(doneText), 'the sheet confirms the amount sent', doneText.replace(/\n/g, ' ').slice(0, 160));
const after = await until(() => balance(PAGE), (b) => b - before >= 1_000_000);
check(after - before === 1_000_000, 'the owner received exactly 1 GNOT', `${before} -> ${after}`);
const supportAfter = await until(() => evalHub(`Support("${PAGE}", "${FAN}")`), (v) => v !== supportBefore);
check(supportAfter !== supportBefore, 'the hub records the support', supportAfter.replace(/\n/g, ' '));
const view = await evalHub(`GetPage("${PAGE}")`);
check(view.includes(MSG), 'the public message is in the hub\'s recent supporters');
await p.close();
const page = await open(`${APP}/nym-norenfan001`);
await page.waitForSelector(`text=${MSG}`, { timeout: 30000 }).catch(() => undefined);
check((await text(page)).includes(MSG), 'the page shows the new supporter and message, read from the chain');

// 3. Not enough GNOT.
await switchTo('Account 3');
p = await openSheet();
// More than any test wallet holds (the faucet tops them up to about 50 GNOT).
await p.locator('input[aria-label="Any amount in GNOT"]').fill('900');
await sleep(2500);
const poor = await text(p);
check(/Not enough GNOT/i.test(poor), 'a fan without enough GNOT is told before Adena opens', poor.match(/Not enough GNOT[^|]*/i)?.[0] ?? '');
check(await p.locator('.sheet .go').isDisabled(), 'the send button is disabled');
await shot(p, 'j3-4-not-enough');
const prompts = ctx.pages().filter((x) => x.url().includes('approve'));
check(prompts.length === 0, 'no Adena window opened');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
