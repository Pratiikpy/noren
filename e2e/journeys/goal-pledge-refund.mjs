// J4b, hub v5 (ADR-38), live on onyx with real Adena. Owner: Account 2
// (nym-sealfan001). Backer: Account 4, who has never paid this page.
//  1. The pledge names its goal in the transaction.
//  2. The owner cancels and opens a new goal while the old one still holds the
//     pledge: the old goal stays listed (app and gnoweb) with its refund.
//  3. The backer takes the pledge back from that earlier goal: the GNOT comes
//     back, the list empties, and a pledge taken back no longer counts as
//     support (no seal, not a supporter).
import { balance, browser, checks, evalHub, render, sleep, switchTo, until, APP } from '../lib.mjs';

const PAGE = 'g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av';
const HANDLE = 'nym-sealfan001';
const FAN = 'g1srtfvnn0huukrnkpdsmpkp6mwesj6upds4c7tz';
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();
const tag = Date.now().toString(36);
const page = () => evalHub(`GetPage("${PAGE}")`);
const held = async (id) => Number(/\((\d+) int64\)/.exec(await evalHub(`PledgeOf("${PAGE}", ${id}, "${FAN}")`))?.[1] ?? 0);
const goalId = async (title) => Number(new RegExp(`\\(struct\\{\\((\\d+) int\\),\\("${title}" string\\)`).exec(await page())?.[1] ?? NaN);

async function ownerPanel() {
  await switchTo('Account 2');
  const p = await open(`${APP}/make`);
  await p.waitForSelector('text=Publish your changes', { timeout: 90000 });
  await sleep(2500);
  return p;
}
async function startGoal(title) {
  const p = await ownerPanel();
  await p.locator('label.f', { hasText: 'Goal' }).locator('input').fill(title);
  await p.locator('label.f', { hasText: 'Target (GNOT)' }).locator('input').fill('50');
  await p.locator('label.f', { hasText: 'Runs for (days)' }).locator('input').fill('1');
  await sleep(500);
  await p.getByRole('button', { name: 'Start this goal' }).click();
  await approve('Approve');
  await until(page, (v) => v.includes(title), 120000);
  return p;
}
async function cancelGoal() {
  const p = await ownerPanel();
  await p.getByRole('button', { name: 'Cancel this goal' }).click();
  await approve('Approve');
  await until(page, (v) => !/\("open" string\)/.test(v), 120000);
  return p;
}

if (/\("open" string\)/.test(await page())) {
  await cancelGoal();
  console.log('      closed a goal left open by an earlier run');
}

// 1. A pledge names its goal.
await startGoal(`J4b first ${tag}`);
const first = await goalId(`J4b first ${tag}`);
check(Number.isFinite(first), 'the owner started the first goal', `goal ${first}`);
await switchTo('Account 4');
let p = await open(`${APP}/${HANDLE}`);
await p.getByRole('button', { name: /Back this goal/ }).click();
await p.waitForSelector('.amts', { timeout: 30000 });
await p.locator('input[aria-label="Any amount in GNOT"]').fill('1');
await sleep(600);
await p.locator('.sheet .go').click();
const adena = await approve('Approve');
// Adena draws argument values right to left, so their text reads reversed.
const rev = (s) => s.split('').reverse().join('');
check(/Pledge/.test(adena) && adena.includes(`arg2 | ${rev(String(first))} |`), 'Adena shows the pledge naming the goal number', adena.replace(/\n/g, ' ').slice(0, 260));
await p.waitForSelector('.done', { timeout: 120000 });
check((await until(() => held(first), (h) => h === 1_000_000)) === 1_000_000, 'the hub holds the 1 GNOT pledge for that goal');
check((await evalHub(`IsSupporter("${PAGE}", "${FAN}")`)).includes('true'), 'while the pledge stands, the backer counts as a supporter');

// 2. Cancel, open a new goal: the old one stays listed with its refund.
await cancelGoal();
await startGoal(`J4b second ${tag}`);
const second = await goalId(`J4b second ${tag}`);
const v = await page();
check(second === first + 1 && v.includes(`J4b first ${tag}`), 'a new goal opened while the old one still holds a pledge, and GetPage still lists the old one', `first ${first}, second ${second}`);
const gw = await render(`gno.land/r/${HANDLE}/home`);
check(gw.includes(`J4b first ${tag} (earlier goal)`) && gw.includes(`func=Refund`) && gw.includes(`goalID=${first}`), 'gnoweb lists the earlier goal with a refund button for it');
check(gw.includes(`func=Pledge`) && gw.includes(`goalID=${second}`), 'gnoweb\'s pledge button names the new goal');
await switchTo('Account 4');
p = await open(`${APP}/${HANDLE}`);
await p.waitForSelector('.pg', { timeout: 90000 });
await sleep(1500);
const before = await text(p);
check(before.includes(`J4b first ${tag}`) && /earlier goal/.test(before) && /Backed this one\? Take your pledge back/.test(before), 'the app page shows the earlier goal with its refund button', (before.match(/J4b first[^|]*\|[^|]*\|[^|]*/) ?? [''])[0]);
await shot(p, 'j4b-1-earlier-goal');

// 3. Refund from the earlier goal: GNOT back, list empty, no seal.
const fanBefore = await balance(FAN);
await p.getByRole('button', { name: /Backed this one\? Take your pledge back/ }).click();
await p.waitForSelector('.sheet .go', { timeout: 30000 });
const sheet = await p.locator('.sheet').innerText();
check(/Take back 1 GNOT/.test(sheet) && /seal goes with it/.test(sheet), 'the refund sheet names the pledge and says the seal goes with it', sheet.replace(/\n/g, ' ').slice(0, 260));
await p.locator('.sheet .go').click();
await approve('Approve');
await p.waitForSelector('.done', { timeout: 120000 });
const fanAfter = await until(() => balance(FAN), (b) => b > fanBefore, 90000);
check(fanAfter - fanBefore > 900_000 && fanAfter - fanBefore <= 1_000_000, 'the backer got the pledge back (less the network fee)', `${fanBefore} -> ${fanAfter}`);
check((await until(() => held(first), (h) => h === 0)) === 0, 'the hub no longer holds it');
const after = await until(page, (x) => !x.includes(`J4b first ${tag}`), 60000);
check(!after.includes(`J4b first ${tag}`), 'the earlier goal leaves the list once nothing is held');
check((await evalHub(`IsSupporter("${PAGE}", "${FAN}")`)).includes('false'), 'a pledge taken back no longer counts as support');
const seals = await evalHub(`SealsOf("${FAN}")`);
check(!seals.includes(PAGE) && !seals.includes('sealfan'), 'the seal is gone', seals.trim().slice(0, 120));
await shot(p, 'j4b-2-refunded');

await cancelGoal();
check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
