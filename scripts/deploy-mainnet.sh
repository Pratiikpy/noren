#!/usr/bin/env bash
# Deploys Noren to gno.land mainnet (gnoland-1) with gnokey, in dependency
# order, and opens Noren's own page on the mainnet hub. See docs/MAINNET.md.
#
# Usage: scripts/deploy-mainnet.sh <gnokey key name>
#
# The key must be the one that deployed Noren on the testnet
# (g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d), funded with about 40 GNOT.
# gnokey asks for the key's password once per transaction. Each package goes
# live only after the chain's approver enables it; the script waits for that
# before sending the next one. Running it again skips what is already live.
set -euo pipefail

KEY="${1:?usage: scripts/deploy-mainnet.sh <gnokey key name>}"
REMOTE="${NOREN_MAINNET_RPC:-https://rpc.gno.land:443}"
CHAIN="gnoland-1"
DEPLOYER="g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d"
NAME="nym-noren001"
root="$(cd "$(dirname "$0")/.." && pwd)"

need() { command -v "$1" >/dev/null || { echo "missing: $1" >&2; exit 1; }; }
need gnokey
need base64

# The key must be the testnet deployer: the hackathon asks for the same key,
# and the home realm refuses a deploy signed by anyone but its owner.
addr="$(gnokey list | grep -E "^[0-9]+\. ${KEY} " | grep -o 'g1[0-9a-z]\{38\}' | head -1 || true)"
if [ "$addr" != "$DEPLOYER" ]; then
  echo "key '${KEY}' is ${addr:-not found}; it must be ${DEPLOYER}" >&2
  exit 1
fi

status() { # live | inert | absent
  gnokey query vm/qpkgmeta_json -data "$1" -remote "$REMOTE" 2>/dev/null | grep -o '"status":"[a-z]*"' | cut -d'"' -f4 || true
}

wait_live() {
  for _ in $(seq 1 90); do
    [ "$(status "$1")" = "live" ] && { echo "  live: $1"; return 0; }
    sleep 10
  done
  echo "  $1 is still not live after 15 minutes: check it with 'gnokey query vm/qpkgmeta_json -data $1 -remote $REMOTE'" >&2
  exit 1
}

deploy() { # <package path> <source dir> <gas wanted> <max deposit in ugnot>
  local path="$1" dir="$2" gas="$3" deposit="$4"
  if [ "$(status "$path")" = "live" ]; then
    echo "already live: $path"
    return 0
  fi
  local stage
  stage="$(mktemp -d)"
  # Tests stay home: only the package's own files and gnomod.toml go on chain.
  find "$dir" -maxdepth 1 -type f \( -name '*.gno' ! -name '*_test.gno' ! -name '*_filetest.gno' -o -name 'gnomod.toml' \) -exec cp {} "$stage/" \;
  echo "deploying $path"
  gnokey maketx addpkg -pkgpath "$path" -pkgdir "$stage" \
    -gas-fee "$((gas / 1000))ugnot" -gas-wanted "$gas" -max-deposit "${deposit}ugnot" \
    -chainid "$CHAIN" -remote "$REMOTE" -broadcast "$KEY"
  rm -rf "$stage"
  wait_live "$path"
}

call() { # <realm> <func> <gas wanted> <args...>
  local realm="$1" fn="$2" gas="$3"
  shift 3
  local args=()
  for a in "$@"; do args+=(-args "$a"); done
  gnokey maketx call -pkgpath "$realm" -func "$fn" "${args[@]}" \
    -gas-fee "$((gas / 1000))ugnot" -gas-wanted "$gas" -max-deposit 5000000ugnot \
    -chainid "$CHAIN" -remote "$REMOTE" -broadcast "$KEY"
}

# 1. The gno.land name (free on mainnet: registerPrice is 0).
owner="$(gnokey query vm/qeval -data "gno.land/r/sys/users.ResolveName(\"${NAME}\")" -remote "$REMOTE" 2>/dev/null || true)"
if echo "$owner" | grep -q "$DEPLOYER"; then
  echo "already registered: $NAME"
else
  echo "registering $NAME"
  call gno.land/r/sys/namereg/v0 Register 30000000 "$NAME"
fi

# 2. The packages, each after what it imports. Deposits are the testnet's
#    measured storage (vm/qstorage) with room to spare.
deploy gno.land/p/nym-noren001/noren/v3  "$root/gno/p/noren/v3"  150000000 15000000
deploy gno.land/p/nym-noren001/page/v4   "$root/gno/p/page/v4"   80000000  2000000
deploy gno.land/p/nym-noren001/blocks/v1 "$root/gno/p/blocks/v1" 60000000  2000000
deploy gno.land/r/nym-noren001/hub/v1    "$root/mainnet/r/hub/v1"  200000000 25000000
deploy gno.land/r/nym-noren001/perks/v1  "$root/mainnet/r/perks/v1" 80000000 3000000
deploy gno.land/r/nym-noren001/home      "$root/mainnet/r/home"   80000000  5000000

# 3. Noren's own page on the hub, and its card.
if gnokey query vm/qeval -data "gno.land/r/nym-noren001/hub/v1.HasPage(\"${DEPLOYER}\")" -remote "$REMOTE" 2>/dev/null | grep -q true; then
  echo "already open: Noren's page"
else
  call gno.land/r/nym-noren001/hub/v1 OpenPage 60000000 matcha 1000000 "ありがとう! Every matcha keeps Noren brewing." true
  call gno.land/r/nym-noren001/hub/v1 SetCard 30000000 "Noren 暖簾" "Little pages on gno.land: links, tips, goals and a wall of wishes." "" sakura ""
fi

echo
echo "Done. Mainnet links for DoraHacks:"
echo "  Mainnet deployment link: https://gno.land/r/nym-noren001/home"
echo "  Mainnet realm or package path: gno.land/r/nym-noren001/hub/v1"
