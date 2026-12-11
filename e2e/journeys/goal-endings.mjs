// J4 Back a goal, all three endings, with Account 1 (Fan Test)
// as owner and Account 2 as backer:
//   A. missed: a goal of about 9 minutes, a 1 GNOT pledge, the deadline
//      passes, the owner cannot withdraw, the backer takes the pledge back;
//   B. cancelled: the owner cancels, the backer takes the pledge back;
//   C. met: a 1 GNOT goal, a 1 GNOT pledge, the owner withdraws it.
// Truth: balances and the hub's goal records on chain, and at the end the hub
// holds nothing for these goals.
import { balance, browser, checks, chain, evalHub, sleep, until, APP, switchTo } from '../lib.mjs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const FAN = 'g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av';
const as = (acc) => switchTo(acc);
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();
const held = async (id) => Number(/\((\d+) int64\)/.exec(await evalHub(`PledgeOf("${PAGE}", ${id}, "${FAN}")`))?.[1] ?? 0);

async function ownerPanel() {
  await as('Account 1');
  const p = await open(`${APP}/make`);
  await p.waitForSelector('text=Publish your changes', { timeout: 60000 });
  await sleep(2500);
  return p;
}

async function startGoal(title, target, days) {
  const p = await ownerPanel();
  await p.locator('label.f', { hasText: 'Goal' }).locator('input').fill(title);
  await p.locator('label.f', { hasText: 'Target (GNOT)' }).locator('input').fill(target);
  await p.locator('label.f', { hasText: 'Runs for (days)' }).locator('input').fill(days);
  await sleep(500);
  await p.getByRole('button', { name: 'Start this goal' }).click();
  await approve('Approve');
  await until(async () => (await evalHub(`GetPage("${PAGE}")`)).includes(title), (v) => v, 90000);
  return p;
}

async function pledge(amount) {
  await as('Account 2');
  const p = await open(`${APP}/nym-norenfan001`);
  await p.getByRole('button', { name: /Back this goal/ }).click();
  await p.waitForSelector('.amts', { timeout: 30000 });
  await p.locator('input[aria-label="Any amount in GNOT"]').fill(amount);
  await sleep(600);
  const label = await p.locator('.sheet .go').innerText();
  await p.locator('.sheet .go').click();
  await approve('Approve');
  await p.waitForSelector('.done', { timeout: 120000 });
  return { p, label };
}

async function refund() {
  await as('Account 2');
  const p = await open(`${APP}/nym-norenfan001`);
  await p.getByRole('button', { name: /take your pledge back/ }).click();
  await p.waitForSelector('.go', { timeout: 30000 });
  const label = await p.locator('.sheet .go').innerText();
  await p.locator('.sheet .go').click();
  await approve('Approve');
  await p.waitForSelector('.done', { timeout: 120000 });
  return { p, label };
}

async function goalId(title) {
  const v = await evalHub(`GetPage("${PAGE}")`);
  const m = new RegExp(`\\(struct\\{\\((\\d+) int\\),\\("${title}" string\\)`).exec(v);
  return m ? Number(m[1]) : NaN;
}

// A goal left open by an earlier, interrupted run blocks a new one: close it first.
if (/("open" string)/.test(await evalHub(`GetPage("${PAGE}")`))) {
  const p0 = await ownerPanel();
  await p0.getByRole('button', { name: 'Cancel this goal' }).click();
  await approve('Approve');
  await until(() => evalHub(`GetPage("${PAGE}")`), (v) => !/("open" string)/.test(v), 90000);
  console.log('      closed a goal left open by an earlier run');
}

// A. Missed. An interrupted run may have left a short goal that already
// missed its deadline with this backer's pledge held: that is this case's
// state, so it is used instead of waiting out a new one.
const tag = Date.now().toString(36);
const current = await evalHub(`GetPage("${PAGE}")`);
const leftover = /\(struct\{\((\d+) int\),\("(J4 missed [a-z0-9]+)" string\)[^}]*\("failed" string\)/.exec(current);
let idA;
let p;
let r;
let fanBefore;
if (leftover && (await held(Number(leftover[1]))) === 1_000_000) {
  idA = Number(leftover[1]);
  console.log(`      using goal ${idA} ("${leftover[2]}"), which missed its deadline with a 1 GNOT pledge held`);
  check(true, 'a short goal with a 1 GNOT pledge in escrow has passed its deadline', `goal ${idA}`);
} else {
  p = await startGoal(`J4 missed ${tag}`, '50', '0.006');
  idA = await goalId(`J4 missed ${tag}`);
  check(Number.isFinite(idA), 'the owner started a short goal', `goal ${idA}`);
  await shot(p, 'j4-1-goal-started');
  r = await pledge('1');
  check(/Pledge 1 GNOT/.test(r.label), 'the pledge button names the amount', r.label);
  const heldA = await until(() => held(idA), (h) => h === 1_000_000);
  check(heldA === 1_000_000, 'the hub holds the 1 GNOT pledge in escrow', String(heldA));
  await shot(r.p, 'j4-2-pledged');
  const deadline = Number(/(\d+) int64\),\("open" string\)/.exec(await evalHub(`GetGoal("${PAGE}", ${idA})`))?.[1] ?? 0);
  console.log(`      waiting for the deadline at block ${deadline}…`);
  await until(async () => Number(await (await chain()).getBlockNumber()), (h) => h > deadline + 1, 20 * 60000);
}
p = await ownerPanel();
const ownerView = await text(p);
check(/missed its target; backers can take their pledges back/.test(ownerView) && !/Withdraw \d/.test(ownerView), 'after the deadline the owner sees it missed and has no Withdraw', ownerView.match(/J4 missed[^|]*/)?.[0] ?? '');
await shot(p, 'j4-3-owner-missed');
fanBefore = await balance(FAN);
r = await refund();
check(/Take back 1 GNOT/.test(r.label), 'the refund names the backer\'s pledge', r.label);
const fanAfter = await until(() => balance(FAN), (b) => b > fanBefore);
check(fanAfter - fanBefore > 900_000 && fanAfter - fanBefore <= 1_000_000, 'the backer got the pledge back (less the network fee)', `${fanBefore} -> ${fanAfter}`);
check((await until(() => held(idA), (h) => h === 0)) === 0, 'the hub no longer holds the pledge');
await shot(r.p, 'j4-4-refunded');

// B. Cancelled.
p = await startGoal(`J4 cancelled ${tag}`, '50', '1');
const idB = await goalId(`J4 cancelled ${tag}`);
r = await pledge('1');
await until(() => held(idB), (h) => h === 1_000_000);
p = await ownerPanel();
await p.getByRole('button', { name: 'Cancel this goal' }).click();
await approve('Approve');
const cancelled = await until(() => evalHub(`GetGoal("${PAGE}", ${idB})`), (v) => v.includes('"cancelled"'), 90000);
check(cancelled.includes('"cancelled"'), 'the owner cancelled the goal');
fanBefore = await balance(FAN);
r = await refund();
const fanAfterB = await until(() => balance(FAN), (b) => b > fanBefore);
check(fanAfterB - fanBefore > 900_000, 'the backer took the pledge back from the cancelled goal', `${fanBefore} -> ${fanAfterB}`);

// C. Met and withdrawn.
p = await startGoal(`J4 met ${tag}`, '1', '1');
const idC = await goalId(`J4 met ${tag}`);
r = await pledge('1');
const met = await until(() => evalHub(`GetGoal("${PAGE}", ${idC})`), (v) => v.includes('"succeeded"'), 90000);
check(met.includes('"succeeded"'), 'the goal reached its target');
p = await ownerPanel();
check(/Reached! You can withdraw it now/.test(await text(p)) && !(await p.getByRole('button', { name: 'Cancel this goal' }).count()), 'the owner can withdraw and can no longer cancel');
const ownerBefore = await balance(PAGE);
await p.getByRole('button', { name: /Withdraw 1 GNOT/ }).click();
await approve('Approve');
const ownerAfter = await until(() => balance(PAGE), (b) => b > ownerBefore);
check(ownerAfter - ownerBefore > 900_000, 'the owner withdrew the 1 GNOT', `${ownerBefore} -> ${ownerAfter}`);
check((await until(() => evalHub(`GetGoal("${PAGE}", ${idC})`), (v) => v.includes('"withdrawn"'))).includes('"withdrawn"'), 'the goal reads as withdrawn');
await shot(p, 'j4-5-withdrawn');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
