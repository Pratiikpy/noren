// Records real product footage for the launch film: the production app and
// gnoweb, driven like a person would, at 1440×900 (and an iPhone for the
// phone shot). Usage: node film-footage.mjs <output folder>
import { chromium, devices } from 'playwright';
import { mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2];
const APP = process.env.NOREN_E2E_APP || 'http://localhost:3001';
const GNOWEB = 'https://onyx.testnets.gno.land';
const exe = process.env.NOREN_E2E_CHROME;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(exe ? { executablePath: exe } : {});

async function take(name, opts, run) {
  const size = opts.viewport ?? { width: 1440, height: 900 };
  const ctx = await browser.newContext({ ...opts, viewport: size, recordVideo: { dir: OUT, size } });
  const page = await ctx.newPage();
  await run(page);
  const video = page.video();
  await ctx.close();
  renameSync(await video.path(), join(OUT, `${name}.webm`));
  console.log('recorded', name);
}

const pause = (p, ms) => p.waitForTimeout(ms);
async function glide(p, to, ms = 2400) {
  await p.evaluate(async ([target, dur]) => {
    const from = window.scrollY;
    const t0 = performance.now();
    await new Promise((done) => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        window.scrollTo(0, from + (target - from) * e);
        k < 1 ? requestAnimationFrame(step) : done();
      };
      requestAnimationFrame(step);
    });
  }, [to, ms]);
}
async function typeSlow(locator, text) {
  await locator.click();
  await locator.fill('');
  await locator.pressSequentially(text, { delay: 70 });
}

// A. Building a page: the preview follows every change.
await take('editor', {}, async (p) => {
  await p.goto(`${APP}/make`, { waitUntil: 'networkidle', timeout: 120000 });
  await pause(p, 1500);
  await typeSlow(p.locator('input.stem'), 'hanamori');
  await pause(p, 500);
  await typeSlow(p.getByLabel('Display name'), 'Hana Mori');
  await pause(p, 500);
  await typeSlow(p.getByLabel('Bio'), 'Tiny gnomes, drawn weekly. Stickers and a zine.');
  await pause(p, 700);
  const look = p.locator('#mk-look');
  await look.scrollIntoViewIfNeeded();
  await glide(p, (await p.evaluate(() => document.getElementById('mk-look')?.getBoundingClientRect().top ?? 0)) + (await p.evaluate(() => window.scrollY)) - 120, 1400);
  for (const t of ['Sora', 'Matcha', 'Fuji', 'Sakura']) {
    await p.getByRole('button', { name: new RegExp(`^${t}`) }).first().click().catch(() => {});
    await pause(p, 900);
  }
  for (const l of ['Cards', 'Grid', 'Stack']) {
    await p.getByRole('button', { name: new RegExp(`^${l}`) }).first().click().catch(() => {});
    await pause(p, 900);
  }
  await pause(p, 1000);
});

// B. A fan's view of a page.
await take('fanpage', {}, async (p) => {
  await p.goto(`${APP}/nym-norenfan001`, { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForSelector('.pubcard', { timeout: 90000 });
  await pause(p, 1800);
  await glide(p, 700, 3200);
  await pause(p, 900);
  await glide(p, 1500, 3200);
  await pause(p, 900);
  await glide(p, 0, 2600);
  await pause(p, 800);
});

// C. Discover: the street of pages.
await take('discover', {}, async (p) => {
  await p.goto(`${APP}/discover`, { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForSelector('.shop', { timeout: 90000 });
  await pause(p, 1800);
  await p.getByRole('button', { name: 'Newest' }).click();
  await pause(p, 1400);
  await p.locator('.shop').first().hover();
  await pause(p, 1600);
});

// D. The same page on gno.land, straight from the chain.
await take('gnoweb', {}, async (p) => {
  await p.goto(`${GNOWEB}/u/nym-norenfan001`, { waitUntil: 'networkidle', timeout: 120000 });
  await pause(p, 1800);
  await glide(p, 800, 3600);
  await pause(p, 900);
  await glide(p, 1700, 3600);
  await pause(p, 1000);
});

// E. The landing.
await take('landing', {}, async (p) => {
  await p.goto(`${APP}/`, { waitUntil: 'networkidle', timeout: 120000 });
  await pause(p, 2500);
  await glide(p, 900, 3200);
  await pause(p, 1200);
});

// F. On a phone.
await take('phone', { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }, async (p) => {
  await p.goto(`${APP}/nym-norenfan001`, { waitUntil: 'networkidle', timeout: 120000 });
  await p.waitForSelector('.pubcard', { timeout: 90000 });
  await pause(p, 1800);
  await glide(p, 900, 3600);
  await pause(p, 1200);
});

await browser.close();
