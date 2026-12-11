// Shared helpers for the live journeys: a real Chromium with the real Adena
// extension (launch.mjs, over the Chrome DevTools Protocol), the app against
// onyx, and chain reads straight from onyx's RPC as the source of truth.
// Every machine-specific value comes from the environment (README.md).
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GnoJSONRPCProvider } from '@gnolang/gno-js-client';

const here = dirname(fileURLToPath(import.meta.url));
export const APP = process.env.NOREN_E2E_APP || 'http://localhost:3001';
export const HUB = process.env.NOREN_E2E_HUB || 'gno.land/r/nym-noren001/hub/v6';
export const RPC = process.env.NOREN_E2E_RPC || 'https://rpc.onyx.testnets.gno.land:443';
export const CDP = process.env.NOREN_E2E_CDP || 'http://127.0.0.1:9333';
/** The disposable test profile's Adena lock password. */
export const PASSWORD = process.env.NOREN_E2E_PASSWORD || '';
if (!PASSWORD) throw new Error('Set NOREN_E2E_PASSWORD to the test profile\'s Adena password (README.md).');
export const SHOTS = process.env.NOREN_E2E_OUT || join(here, 'out');
mkdirSync(SHOTS, { recursive: true });

/** Adena's popup page in the running browser (its extension id depends on where it was loaded from). */
export async function adenaPopup(ctx) {
  let sw = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
  return `chrome-extension://${sw.url().split('/')[2]}/popup.html`;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let provider;
export async function chain() {
  provider ??= await GnoJSONRPCProvider.create(RPC);
  return provider;
}
export async function evalHub(expr, path = HUB) {
  return (await chain()).evaluateExpression(path, expr);
}
export async function balance(addr) {
  return (await chain()).getBalance(addr, 'ugnot');
}
export async function render(path, sub = '') {
  return (await chain()).getRenderOutput(path, sub);
}

/**
 * Reads the chain until a value satisfies want, or until timeout. Reads right
 * after a transaction can come from a node a block behind, so a check on
 * chain state waits for the state, never for a fixed time.
 */
export async function until(read, want, timeout = 60000) {
  const t0 = Date.now();
  let v = await read();
  while (!want(v) && Date.now() - t0 < timeout) {
    await sleep(2000);
    v = await read();
  }
  return v;
}

/** Connects to the running browser. Every app page gets error listeners. */
export async function browser() {
  const b = await chromium.connectOverCDP(CDP);
  const ctx = b.contexts()[0];
  // Leftovers from an earlier run (an unanswered approval, old login tabs,
  // error pages) would be mistaken for this run's: close them first.
  for (const x of ctx.pages()) {
    const u = x.url();
    if ((u.includes('popup.html') && (u.includes('approve') || u.includes('#/login'))) || u.startsWith('chrome-error://')) {
      await x.close().catch(() => undefined);
    }
  }
  const errors = [];
  async function open(url, { fresh = true } = {}) {
    if (fresh) for (const x of ctx.pages()) if (x.url().startsWith(APP)) await x.close();
    const p = await ctx.newPage();
    p.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text().slice(0, 240)}`));
    p.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 240)}`));
    p.on('requestfailed', (r) => {
      const u = r.url();
      // Next's dev HMR and aborted RSC prefetches on navigation are not product failures.
      if (/webpack-hmr|_next\/static\/webpack|__nextjs_original-stack-frame/.test(u) || r.failure()?.errorText === 'net::ERR_ABORTED') return;
      errors.push(`requestfailed: ${u.slice(0, 160)} ${r.failure()?.errorText}`);
    });
    await p.goto(url, { waitUntil: 'domcontentloaded' });
    return p;
  }
  async function shot(p, name) {
    const file = `${SHOTS}/${name}.png`;
    await p.screenshot({ path: file, fullPage: true });
    return file;
  }
  /** Waits for Adena's approval window, unlocks it if locked, clicks `button`. */
  /** button: a label, or several (the first one present is clicked). */
  async function approve(button = 'Approve', { timeout = 30000 } = {}) {
    const labels = Array.isArray(button) ? button : [button];
    const t0 = Date.now();
    let pp;
    while (Date.now() - t0 < timeout && !(pp = ctx.pages().find((x) => x.url().includes('popup.html') && x.url().includes('approve')))) await sleep(500);
    if (!pp) throw new Error('no Adena approval window opened');
    await sleep(1500);
    if (await pp.locator('input[type=password]').count()) {
      await pp.locator('input[type=password]').fill(PASSWORD);
      await pp.locator('button').filter({ hasText: 'Unlock' }).click();
      await sleep(3000);
    }
    await pp.waitForFunction((ts) => [...document.querySelectorAll('button')].some((b) => ts.some((t) => b.textContent.includes(t)) && !b.disabled), labels, { timeout: 20000 });
    const present = await pp.evaluate((ts) => ts.find((t) => [...document.querySelectorAll('button')].some((b) => b.textContent.includes(t) && !b.disabled)), labels);
    await sleep(1500);
    const shown = (await pp.locator('body').innerText()).replace(/\n+/g, ' | ').slice(0, 4000);
    await pp.screenshot({ path: `${SHOTS}/adena-${Date.now()}.png` }).catch(() => undefined);
    const btn = pp.locator('button').filter({ hasText: present }).last();
    await btn.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const bx = await btn.boundingBox();
    await pp.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);
    // Adena shows a result screen with Close after broadcasting.
    for (let i = 0; i < 40; i++) {
      await sleep(1000);
      const still = ctx.pages().find((x) => x.url().includes('popup.html') && x.url().includes('approve'));
      if (!still) break;
      const close = still.locator('button').filter({ hasText: 'Close' }).last();
      if (await close.count().catch(() => 0)) {
        const cb = await close.boundingBox().catch(() => null);
        if (cb) await still.mouse.click(cb.x + cb.width / 2, cb.y + cb.height / 2);
        break;
      }
    }
    return shown;
  }
  async function text(p) {
    return (await p.locator('body').innerText()).replace(/\n+/g, ' | ');
  }
  return { b, ctx, open, shot, approve, text, errors, close: () => b.close() };
}

/** A tiny check recorder: PASS / FAIL lines with evidence, and an exit code. */
export function checks() {
  let failed = 0;
  const lines = [];
  return {
    check(pass, what, evidence = '') {
      if (!pass) failed++;
      const line = `${pass ? 'PASS' : 'FAIL'}  ${what}${evidence ? `\n      ${evidence}` : ''}`;
      lines.push(line);
      console.log(line);
    },
    done() {
      console.log(`\n${failed ? `${failed} check(s) failed` : 'every check passed'}`);
      return failed;
    },
  };
}

/**
 * Makes an Adena account active. Adena locks itself after a while, and its
 * account screen can be slow to draw, so a failed switch is tried again.
 */
export async function switchTo(account, tries = 6) {
  // Asynchronous on purpose: a synchronous child process would freeze this
  // process's own browser connection, and Chrome then holds the switch's new
  // page until that connection answers, so the switch could never finish.
  const { execFile } = await import('node:child_process');
  const run = () => new Promise((resolve, reject) => execFile(process.execPath, [join(here, 'switch.mjs'), account], { timeout: 90000 }, (e, out, err) => (e ? reject(Object.assign(e, { stdout: out, stderr: err })) : resolve(out))));
  for (let i = 1; i <= tries; i++) {
    try {
      await run();
      return;
    } catch (e) {
      if (i === tries) throw new Error(`could not switch Adena to ${account}: ${e.message} ${String(e.stderr || '').split(/\r?\n/).filter((l) => !/^\s+at /.test(l)).slice(0, 4).join(' | ')}`);
      await sleep(8000);
    }
  }
}
