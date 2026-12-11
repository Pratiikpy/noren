// J9 Discover: every listed page on the hub's street is shown,
// the three sorts change the order as their rule says, search narrows the
// cards, a card opens that page, and a search with no match shows the
// not-found state. Truth: the hub's Street read.
import { browser, checks, evalHub, sleep, APP } from '../lib.mjs';

const { open, shot, text, errors, close } = await browser();
const { check, done } = checks();

const street = await evalHub('Street(0, 50)');
const listed = [...street.matchAll(/\("(g1[02-9ac-hj-np-z]{38})" string\)/g)].map((m) => m[1]);
check(listed.length >= 2, 'the hub lists pages on its street', `${listed.length} listed`);

const p = await open(`${APP}/discover`);
await p.waitForSelector('.shop', { timeout: 60000 });
await sleep(1500);
const cards = await p.locator('.shop').count();
check(cards === listed.length, 'Discover shows one card per listed page', `${cards} cards, ${listed.length} on chain`);
await shot(p, 'j9-1-loved');

const order = async () => p.locator('.shop').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
const loved = await order();
await p.getByRole('button', { name: 'Newest' }).click();
await sleep(600);
const newest = await order();
check(newest.length === loved.length && newest.join() !== loved.join(), 'Newest reorders the cards', `${newest[0]} first`);
check((await p.getByRole('button', { name: 'Newest' }).getAttribute('aria-pressed')) === 'true', 'the chosen sort reads as pressed');
await p.getByRole('button', { name: 'Goals running' }).click();
await sleep(600);
const goals = await p.locator('.shop').count();
const withGoal = (street.match(/\(true bool\)\}/g) ?? []).length;
check(goals === withGoal || (goals === 0 && /No goals running right now/.test(await text(p))), 'Goals running shows only pages with a goal', `${goals} cards, ${withGoal} with a goal on chain`);
await shot(p, 'j9-2-goal');

await p.getByRole('button', { name: 'Most loved' }).click();
await p.locator('input[aria-label="Search pages"]').fill('fan');
await sleep(600);
const found = await p.locator('.shop').count();
check(found >= 1 && found < cards, 'search narrows the cards', `${found} match "fan"`);
await p.locator('.shop').first().click();
await p.waitForURL((u) => !u.pathname.startsWith('/discover'), { timeout: 30000 });
await p.waitForSelector('.pubcard', { timeout: 30000 });
check(true, 'a card opens that page', p.url());
await p.goBack();
await p.waitForSelector('input[aria-label="Search pages"]', { timeout: 30000 });
await p.locator('input[aria-label="Search pages"]').fill('zzzz-no-such-page');
await sleep(600);
check(/No pages match “zzzz-no-such-page”/.test(await text(p)), 'a search with no match says so, naming what was searched');
await shot(p, 'j9-3-none');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
