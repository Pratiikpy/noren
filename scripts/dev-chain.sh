#!/usr/bin/env bash
# Starts a local gno chain (gnodev) with the current Noren package, hub and
# Noren's own home realm, then opens a demo page for the default test account.
# Usage: scripts/dev-chain.sh [path/to/gnolang/gno]   (RPC 127.0.0.1:26657, gnoweb 127.0.0.1:8899)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHECKOUT="${1:-$ROOT/../gno}"
python "$ROOT/scripts/sync-deps.py" "$CHECKOUT" >/dev/null
exec gnodev local -no-examples -extra-root "$ROOT/gno" \
  -paths gno.land/p/nym-noren001/page/v0,gno.land/r/nym-noren001/hub/v2,gno.land/r/nym-noren001/home \
  -no-watch -web-listener 127.0.0.1:8899
