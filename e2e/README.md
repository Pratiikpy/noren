# Live journeys

These scripts use Noren the way people do: the web app in a real Chromium, the real Adena wallet extension signing every transaction on the onyx testnet, and the result read back from the chain, never from the screen alone. Each script prints a `PASS` or `FAIL` line per check, records screenshots, and fails on any console error, page error or failed request.

They spend test GNOT and change real testnet state (tips, goals, wishes, paid links) on the test accounts' own pages. Run one at a time: they share one browser and one wallet.

## What you need

- The app running against onyx, by default on `http://localhost:3001` (see `app/README.md`; a production build is what these were run on).
- A Chromium (Playwright's own works: `npx playwright install chromium`).
- The Adena extension as an unpacked folder (the Chrome Web Store build, unzipped).
- A disposable browser profile in which Adena holds the test accounts below, each funded from the faucet. Never use a wallet that holds real funds.

| Account in Adena | Role in the journeys |
|---|---|
| Account 1 | Owns the page `nym-norenfan001` ("Fan Test"): goals, wishlist, paid links, the wall, quick edits, Studio |
| Account 2 | Owns `nym-sealfan001`, and tips and backs Fan Test |
| Account 3 | Buys a paid link, hangs wishes, reacts |
| Account 4 | A backer who has never paid `nym-sealfan001` (goal-pledge-refund) |
| Account 5 | A brand-new wallet with no page and no name (claim-after-tipping) |

The scripts name these accounts' addresses; with other accounts, change them at the top of each script.

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `NOREN_E2E_PASSWORD` | (required) | The test profile's Adena password |
| `NOREN_E2E_ADENA` | (required by `launch.mjs`) | The unpacked Adena extension folder |
| `NOREN_E2E_CHROME` | Playwright's Chromium | A Chromium executable |
| `NOREN_E2E_PROFILE` | `e2e/.profile` | The disposable browser profile |
| `NOREN_E2E_CDP` | `http://127.0.0.1:9333` | The DevTools address the journeys connect to |
| `NOREN_E2E_APP` | `http://localhost:3001` | The app under test |
| `NOREN_E2E_HUB` | `gno.land/r/nym-noren001/hub/v6` | The hub the app uses |
| `NOREN_E2E_RPC` | onyx | The RPC the checks read the truth from |
| `NOREN_E2E_NEW_ADDRESS`, `NOREN_E2E_NEW_ACCOUNT` | (required by `claim-after-tipping.mjs`) | A funded wallet with no page and no name, imported into Adena, and its Adena label; a new one per run, since the journey claims a page with it |
| `NOREN_E2E_OUT` | `e2e/out` | Screenshots and exports |

## Running

```sh
cd e2e && npm install
NOREN_E2E_ADENA=/path/to/adena npm run browser   # keep it running
NOREN_E2E_PASSWORD=… node journeys/tip.mjs        # in another shell, one journey at a time
```

| Script | Journey (docs/USER-JOURNEYS.md) |
|---|---|
| `tip.mjs` | J3: a rejected signature sends nothing; a tip moves exactly its amount to the owner and is recorded on the hub; a wallet that cannot pay is stopped before Adena |
| `goal-endings.mjs` | J4: a goal missed, cancelled and met; refunds and the withdrawal read back from balances |
| `goal-pledge-refund.mjs` | J4b: a pledge names its goal; an earlier goal stays refundable after a new one opens; a refund removes the supporter and the seal |
| `wishlist.mjs` | J5: a wishlist set in the editor fills from tips, on the hub, the page and gnoweb |
| `paid-link.mjs` | J6: a paid link sealed by its owner, bought, opened only by the buyer |
| `wall-and-reactions.mjs` | J7 and J8: wishes, reactions, pinning, hiding, closing the wall |
| `tip-from-gnoweb.mjs` | J12: the ×1 button on gno.land itself tips through the hub |
| `hidden-blocks.mjs` | Hiding blocks in the editor hides them on gnoweb and the app |
| `quick-edits.mjs` | Quick edits: one approval, then edits with no wallet window, then switched off |
| `discover.mjs` | J9: the street, its sorts and search |
| `studio.mjs` | J10: Studio's history checked against the chain, the CSV, the share kit |
| `claim-after-tipping.mjs` | J11 and J1: a new wallet tips, then opens its own page with a new name in one signature |
| `refused-transaction.mjs` | A transaction the chain refuses, said in plain words. It uses gnomcp with the project's agent key to cancel a goal mid-journey |
| `wrong-network.mjs` | Adena on another network: the app asks it to switch, and a refusal sends nothing |
