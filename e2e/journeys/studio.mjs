// J10 Studio, for Fan Test's owner (Account 1), whose page has lived on several
// hub versions. Truth: the history the server builds from both hubs (checked against
// each hub's totals), the hub's own figures, and what the page shows.
//   - the four stats: supporters across both hubs, last 30 days, all-time,
//     goal; no "history doesn't match" warning;
//   - recent activity from the chain, newest first, including v2 history;
//   - Download CSV gives one row per supporter;
//   - the share kit's link and QR; the alerts and quick-edit panels are there;
//   - a wallet with no page sees "No page for this wallet yet".
import { browser, checks, sleep, switchTo, until, APP, SHOTS } from '../lib.mjs';
import { writeFileSync } from 'node:fs';

const PAGE = 'g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey';
const { open, shot, text, errors, close } = await browser();
const { check, done } = checks();

const h = await fetch(`${APP}/api/history`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: PAGE }) }).then((r) => r.json());
check(h.check?.ok === true && h.hubs?.length === 5 && /\/v6$/.test(h.hubs[0]), 'the server\'s history covers all five hubs the page lived on (v6 to v2) and matches their totals', `${h.hubs?.join(', ')} · ${JSON.stringify(h.check)}`);

await switchTo('Account 1');
let p = await open(`${APP}/studio`);
await p.waitForSelector('.stats', { timeout: 120000 });
await sleep(1500);
const stats = await p.locator('.stats').innerText();
const supporters = Number(/Supporters\s+(\d+)/.exec(stats)?.[1]);
check(supporters === h.supporters, 'Studio shows every supporter the history finds, across all hubs', `${supporters} shown, ${h.supporters} in the history`);
// ADR-44: hubs before v6 counted only their own supporters, so a page that moved can show fewer.
check(h.onPage === h.supporters ? !/Your page shows/.test(stats) : new RegExp(`Your page shows ${h.onPage}:`).test(stats), 'Studio says what the page itself shows when it counts fewer', `page ${h.onPage}, history ${h.supporters}`);
const sum = (kinds) => h.activity.filter((a) => kinds.includes(a.kind)).reduce((t, a) => t + a.ugnot, 0);
const net = sum(['tip', 'pledge', 'unlock']) - sum(['refund']);
const shown = Number(/All-time\s+([\d.]+)\s*GNOT/.exec(stats)?.[1]) * 1_000_000;
check(Math.round(shown) === net, 'all-time is what supporters gave minus what was refunded', `${shown / 1e6} GNOT shown, ${net / 1e6} from the history`);
check(!/doesn.t match|history read up to/i.test(await text(p)), 'no history-mismatch warning');
await shot(p, 'j10-1-studio');

const page = await text(p);
console.log('ACT:', page.slice(page.indexOf('Recent activity'), page.indexOf('Recent activity') + 500).replace(/\n/g, ' | '));
// The list shows the newest entries; the full history holds every kind.
const kinds = new Set(h.activity.map((a) => a.kind));
// Every kind among the newest 12 events (the list's first screen) is in the list, in its own words.
const PHRASE = { tip: / sent a /, pledge: / pledged to /, unlock: / unlocked a paid link/, refund: / took back a pledge to /, withdraw: /You collected /, goal: /You set /, ema: / hung a wish/, react: / reacted/ };
const newest = [...h.activity].reverse().slice(0, 12);
const listed = page.slice(page.indexOf('Recent activity'));
const missing = [...new Set(newest.map((a) => a.kind))].filter((k) => !PHRASE[k]?.test(listed));
check(/Recent activity/.test(page) && missing.length === 0 && ['tip', 'pledge', 'unlock', 'refund'].every((k) => kinds.has(k)), 'recent activity lists the newest chain events, and the history holds tips, pledges, unlocks and refunds', `${newest.map((a) => a.kind).join(' ')}${missing.length ? ' · missing ' + missing.join(' ') : ''}`);

// A browser attached over CDP saves downloads to its own folder, so the CSV is
// read from the blob the page hands to the download instead.
await p.evaluate(() => {
  const make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => {
    blob.text().then((t) => (window.__csv = t));
    return make(blob);
  };
});
await p.getByRole('button', { name: 'Download' }).click();
const csv = await until(() => p.evaluate(() => window.__csv ?? ''), (t) => t.length > 0, 15000);
writeFileSync(`${SHOTS}/supporters.csv`, csv);
const rows = csv.trim().split('\n');
check(rows.length - 1 === h.supporters, 'the CSV has one row per supporter (the count Studio shows), under a header', `${rows.length - 1} rows · ${rows[0]}`);

const qr = p.locator('.qrbox img');
check((await qr.count()) === 1 && /nym-norenfan001/.test((await qr.getAttribute('alt')) ?? ''), 'the share kit shows a QR code for the page', (await qr.getAttribute('alt')) ?? '');
const rows3 = await p.locator('text=Where it came from').locator('xpath=ancestor::*[self::section or self::div][2]').innerText().catch(() => '');
const parts = [...rows3.matchAll(/([\d.]+) GNOT/g)].map((m) => Number(m[1]));
const monthShown = Number(/Last 30 days\s+([\d.]+)/.exec(stats)?.[1]);
check(parts.length >= 3 && Math.abs(parts.slice(0, 3).reduce((x, y) => x + y, 0) - monthShown) < 1e-9, 'Where it came from adds up to the 30-day total', `${parts.slice(0, 3).join(' + ')} = ${monthShown}`);
check(/Alerts/.test(await text(p)) && /Quick edits/.test(await text(p)), 'the alerts and quick-edit panels are there');

await switchTo('Account 3');
p = await open(`${APP}/studio`);
await until(async () => text(p), (t) => /No page for this wallet yet|Supporters/.test(t), 60000);
check(/No page for this wallet yet/.test(await text(p)), 'a wallet with no page is told so, with a way to open one');
await shot(p, 'j10-2-no-page');

check(errors.length === 0, 'no console errors, page errors or failed requests', errors.join('\n      '));
await close();
process.exit(done() ? 1 : 0);
