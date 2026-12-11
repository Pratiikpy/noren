#!/usr/bin/env bash
# Starts a local gno chain (gnodev) with the current Noren packages: page
# logic, hub, Noren's own home realm and the supporter-perks example. Once the
# chain answers, scripts/dev-seed.mjs opens a demo page for gnodev's test1.
# Usage: scripts/dev-chain.sh [path/to/gnolang/gno]   (RPC 127.0.0.1:26657, gnoweb 127.0.0.1:8899)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHECKOUT="${1:-$ROOT/../gno}"
python "$ROOT/scripts/sync-deps.py" "$CHECKOUT" >/dev/null
gnodev local -no-examples -extra-root "$ROOT/gno" \
  -paths gno.land/p/nym-noren001/noren/v2,gno.land/p/nym-noren001/page/v3,gno.land/r/nym-noren001/hub/v3,gno.land/r/nym-noren001/hub/v4,gno.land/r/nym-noren001/hub/v5,gno.land/r/nym-noren001/hub/v6,gno.land/r/nym-noren001/home,gno.land/r/nym-noren001/perks/v6 \
  -no-watch -web-listener 127.0.0.1:8899 &
DEV=$!
trap 'kill "$DEV" 2>/dev/null' INT TERM
for _ in $(seq 1 100); do
  if curl -s -m 2 http://127.0.0.1:26657/status >/dev/null; then break; fi
  sleep 1
done
node "$ROOT/scripts/dev-seed.mjs"
wait "$DEV"
