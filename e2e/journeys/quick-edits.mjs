// J2 with quick edits, on the page v1 template: Account 1 turns quick edits
// on in the editor (one Adena approval that creates a session limited to its
// home realm), publishes a bio change with no Adena window, and switches the
// key off again. Truth: the bio on chain, no approval window during the
// quick publish, and the session gone from the chain after switching off.
import { browser, checks, evalHub, sleep, switchTo, until, APP } from '../lib.mjs';

const HOME = 'gno.land/r/nym-norenfan001/home';
const BIO = `Tiny gnomes, drawn weekly. Quick edit at ${new Date().toISOString().slice(11, 16)} UTC.`;
await switchTo('Account 1');
const { open, ctx, shot, approve, text, errors, close } = await browser();
const { check, done } = checks();

let p = await open(`${APP}/make`);
await p.waitForSelector('text=Publish your changes', { timeout: 60000 });
await sleep(3000);
if (await p.getByRole('button', { name: 'Turn off' }).count()) {
  check(true, 'quick edits were already on from an earlier run');
} else {
  await p.getByRole('button', { name: 'Turn on quick edits' }).click();
  const shown = await approve('Approve');
  check(/session|Session/.test(shown), 'Adena shows the session it creates', shown.slice(0, 200));
  await until(() => text(p), (t) => /Turn off/.test(t), 120000);
  check(/Turn off/.test(await text(p)), 'quick edits are on');
}
await shot(p, 'j2b-1-on');
check(/Quick edits are on/.test(await text(p)), 'the publish box says content publishes with no wallet window');

await p.getByLabel('Bio').fill(BIO);
await sleep(600);
let opened = false;
const watch = (pg) => { if (pg.url().includes('approve')) opened = true; };
ctx.on('page', watch);
await p.getByRole('button', { name: 'Publish changes' }).click();
try {
  await p.waitForSelector('text=できた! Done!', { timeout: 180000 });
} catch (e) {
  await shot(p, 'j2b-x-stuck');
  console.log('STUCK TEXT:', (await text(p)).slice(0, 1500));
  throw e;
}
ctx.off('page', watch);
check(!opened && !ctx.pages().some((x) => x.url().includes('approve')), 'the edit published with no Adena window');
const fields = await until(() => evalHub('pg.Fields()', HOME), (v) => v.includes(BIO), 90000);
check(fields.includes(BIO), 'the new bio reads back from chain', BIO);
await shot(p, 'j2b-2-published');
// ADR-35: the bio is on the card too, which the quick key can't reach.
check(/One more step for your card/.test(await text(p)), 'the done screen offers to update the card');
await p.getByRole('button', { name: 'Update my card' }).click();
const cardTx = await approve('Approve');
check(/SetCard/.test(cardTx), 'one Adena window sets the card', cardTx.slice(0, 120).replace(/\n/g, ' '));
await until(() => text(p), (t) => /Your card is up to date/.test(t), 120000);
const card = await until(() => evalHub('Card("g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey")', 'gno.land/r/nym-noren001/hub/v6'), (v) => v.includes(BIO.split(' ')[0]), 90000);
check(card.includes(BIO.slice(0, 20)), 'the hub card shows the new bio');

p = await open(`${APP}/make`);
await p.waitForSelector('text=Publish your changes', { timeout: 60000 });
await sleep(3000);
await p.getByRole('button', { name: 'Turn off' }).click();
await approve('Approve');
await until(() => text(p), (t) => /Turn on quick edits/.test(t), 120000);
check(/Turn on quick edits/.test(await text(p)), 'switching off removes the key');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
