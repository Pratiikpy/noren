// Starts the test browser: Chromium with the Adena extension loaded from a
// folder, a persistent disposable profile, and the DevTools port the journeys
// connect to. Keep it running while journeys run.
//   NOREN_E2E_CHROME   the Chromium executable (Playwright's own works)
//   NOREN_E2E_ADENA    the unpacked Adena extension folder
//   NOREN_E2E_PROFILE  the profile folder (default e2e/.profile, git-ignored)
import { chromium } from 'playwright';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ext = process.env.NOREN_E2E_ADENA;
if (!ext) throw new Error('Set NOREN_E2E_ADENA to the unpacked Adena extension folder (README.md).');
const port = new URL(process.env.NOREN_E2E_CDP || 'http://127.0.0.1:9333').port || '9333';
const ctx = await chromium.launchPersistentContext(process.env.NOREN_E2E_PROFILE || join(here, '.profile'), {
  ...(process.env.NOREN_E2E_CHROME ? { executablePath: process.env.NOREN_E2E_CHROME } : {}),
  headless: false,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, `--remote-debugging-port=${port}`],
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 20000 });
console.log('Adena loaded, extension id', sw.url().split('/')[2]);
setInterval(() => {}, 1 << 30);
