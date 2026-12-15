// Records real product footage for the launch film: the production app and
// gnoweb, driven like a person would, at 1440×900 (and an iPhone for the
// phone shot). Usage: node film-footage.mjs <output folder>
import { chromium, devices } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = process.argv[2];
const APP = process.env.NOREN_E2E_APP || 'http://localhost:3001';
const GNOWEB = 'https://onyx.testnets.gno.land';
const exe = process.env.NOREN_E2E_CHROME;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(exe ? { executablePath: exe } : {});

// Chrome's own screencast streams frames at full device resolution (Playwright's
// recorder captures at the page's CSS size), so a 2x page gives 2880x1800 frames.
// Frames arrive when the page changes; ffmpeg rebuilds a constant 30 fps video
// from their timestamps.
const fwd = (p) => p.split(String.fromCharCode(92)).join('/');
async function take(name, opts, run) {
  const size = opts.viewport ?? { width: 1440, height: 900 };
  const scale = Number(process.env.FILM_SCALE || 2);
  const ctx = await browser.newContext({ ...opts, viewport: size, deviceScaleFactor: scale });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, t: metadata.timestamp });
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: size.width * scale, maxHeight: size.height * scale });
  await run(page);
  await page.waitForTimeout(300);
  await cdp.send('Page.stopScreencast');
  await ctx.close();
  const dir = mkdtempSync(join(tmpdir(), `film-${name}-`));
  const lines = [];
  frames.forEach((f, i) => {
    const file = join(dir, `${String(i).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(f.data, 'base64'));
    const next = frames[i + 1]?.t ?? f.t + 0.5;
    lines.push(`file '${fwd(file)}'`, `duration ${Math.max(0.001, next - f.t).toFixed(4)}`);
  });
  lines.push(`file '${fwd(join(dir, `${String(frames.length - 1).padStart(5, '0')}.jpg`))}'`);
  writeFileSync(join(dir, 'list.txt'), lines.join(String.fromCharCode(10)));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '14', '-preset', 'slow', join(OUT, `${name}.mp4`)]);
  rmSync(dir, { recursive: true, force: true });
  console.log('recorded', name, frames.length, 'frames');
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
