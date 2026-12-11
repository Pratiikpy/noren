// A10: the shared states USER-JOURNEYS lists that had no evidence.
//   1. A transaction refused by the chain: Account 2 opens the pledge sheet
//      for Noren's goal, the owner cancels the goal meanwhile (gnomcp), and
//      the pledge is refused: the fan sees the chain's reason in plain
//      words, nothing moved, and the sheet lets them go back.
//   2. Indexer behind: Studio is served a history that stops short of the
//      chain head; it says it is still catching up instead of showing
//      figures as final.
import { balance, browser, checks, sleep, switchTo, until, APP } from '../lib.mjs';
import { startGnomcp } from '../../scripts/lib/gnomcp.mjs';

const FAN = 'g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av';
await switchTo('Account 2');
const { open, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();

// 1. Refused by the chain.
let p = await open(`${APP}/nym-noren001`);
await p.getByRole('button', { name: /Back this goal/ }).click();
await until(() => p.locator('.sheet').innerText(), (t) => /Pledge|Connect Adena/.test(t), 30000);
if (/Connect Adena/.test(await p.locator('.sheet').innerText())) {
  await p.locator('.sheet').getByRole('button', { name: /Connect Adena/ }).click();
  await approve(['Connect', 'Approve', 'Unlock']).catch(() => undefined);
}
await p.waitForSelector('.sheet .amts', { timeout: 60000 });
await p.locator('input[aria-label="Any amount in GNOT"]').fill('0.5');
await sleep(1500);
console.log('      sheet before:', (await p.locator('.sheet').innerText()).replace(/\n+/g, ' · ').slice(0, 300));
console.log('      button enabled:', await p.locator('.sheet .go').isEnabled());
const g = await startGnomcp({ client: 'noren-a10' });
const cancel = await g.tool('gno_call', { realm: 'gno.land/r/nym-noren001/hub/v6', func: 'CancelGoal', args: [], key: 'default' });
g.close();
check(cancel.ok, 'the owner cancelled the goal while the sheet was open');
const before = await balance(FAN);
await sleep(1000);
console.log('      sheet after cancel:', (await p.locator('.sheet').innerText()).replace(/\n+/g, ' · ').slice(0, 300));
await p.locator('.sheet .go').click({ timeout: 10000 });
await approve(['Approve']).catch(() => undefined); // Adena may refuse to simulate it, or let it go to the chain
await until(() => p.locator('.sheet').innerText(), (t) => /closed a moment ago|no open goal|Nothing was sent|failed|went wrong/i.test(t), 90000);
const sheet = await p.locator('.sheet').innerText();
const said = sheet.split('\n').find((l) => /moment ago/.test(l)) ?? sheet.replace(/\n+/g, ' · ').slice(-200);
check(/goal closed a moment ago\. Nothing was sent/i.test(sheet), 'the fan is told the goal just closed and that nothing was sent', said);
await shot(p, 'a10-1-refused');
const after = await balance(FAN);
check(before - after < 100_000, 'no pledge moved (at most a network fee)', `${before} -> ${after}`);

// 2. Indexer behind.
await switchTo('Account 1');
p = await open(`${APP}/studio`, { fresh: true });
await p.route('**/api/history', async (route) => {
  const res = await route.fetch();
  const body = await res.json();
  body.check = { ok: false, problems: ['history read up to block 1 only'] };
  await route.fulfill({ response: res, json: body });
});
await p.reload();
await until(() => text(p), (t) => /Supporters|catching up|doesn.t match/i.test(t), 120000);
await sleep(1500);
const studio = await text(p);
const note = studio.split(' | ').filter((l) => /catching up|doesn.t match|history/i.test(l)).join(' · ');
check(/catching up|still reading|doesn.t match/i.test(studio), 'Studio says the history is still catching up', note.slice(0, 220));
await shot(p, 'a10-2-indexer-behind');

check(errors.filter((e) => !/api\/history/.test(e)).length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
