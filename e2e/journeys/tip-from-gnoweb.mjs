// J12 Tip from gno.land itself (F26): on gnoweb's
// /u/nym-noren001, the "×1" button is a transaction link to the hub's Tip
// with the page and amount filled in; Adena signs it; the result is the same
// as a tip from the app. Truth: the owner's balance and the hub's records.
import { balance, browser, checks, evalHub, switchTo, until } from '../lib.mjs';

const PAGE = 'g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d';
const FAN = 'g1nhguez98vtnymkzvsm8ezdra6gyzvv0eeex3av';
await switchTo('Account 2');
const { ctx, shot, approve, close } = await browser();
const { check, done } = checks();

const p = await ctx.newPage();
await p.goto('https://onyx.testnets.gno.land/u/nym-noren001', { waitUntil: 'domcontentloaded' });
const link = p.getByRole('link', { name: /×1 · 1 GNOT/ }).first();
await link.waitFor({ timeout: 60000 });
const href = (await link.getAttribute('href')) ?? '';
check(/r\/nym-noren001\/hub\/v6/.test(href) && /func=Tip/.test(href) && /send=1000000ugnot/.test(href) && new RegExp(PAGE).test(href), 'gnoweb\'s ×1 button is a Tip call on hub v6 with the page and 1 GNOT filled in', href.slice(0, 160));
await shot(p, 'j12-1-gnoweb');
const before = await balance(PAGE);
const supportBefore = await evalHub(`Support("${PAGE}", "${FAN}")`);
await link.click();
const shown = await approve(['Approve', 'Connect']).then(async (s) => (/Connect to/.test(s) ? approve('Approve') : s));
check(/Tip/.test(shown), 'Adena shows the Tip from gnoweb', shown.slice(0, 200));
const after = await until(() => balance(PAGE), (b) => b - before >= 1_000_000, 120000);
check(after - before === 1_000_000, 'the owner received exactly 1 GNOT', `${before} -> ${after}`);
const supportAfter = await until(() => evalHub(`Support("${PAGE}", "${FAN}")`), (v) => v !== supportBefore, 60000);
check(supportAfter !== supportBefore, 'the hub records the support', supportAfter.replace(/\n/g, ' '));
await p.reload();
await shot(p, 'j12-2-after');
await p.close();
await close();
process.exit(done() ? 1 : 0);
