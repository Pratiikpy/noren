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

# Mainnet's package approval service (gpas.gno.land) checks each submission and
# enables one that passes about an hour later; a package whose imports are not
# live yet waits in its review queue. So each wave of packages is submitted
# together and the next wave goes only once its imports are live.
wait_live() { # <package path>...
  local p
  for p in "$@"; do
    for i in $(seq 1 480); do # up to 4 hours
      [ "$(status "$p")" = "live" ] && { echo "  live: $p"; continue 2; }
      [ $((i % 30)) -eq 0 ] && echo "  waiting for $p ($((i / 6)) min); see https://gpas.gno.land/?path=$p"
      sleep 30
    done
    echo "  $p is still not live after 4 hours: check https://gpas.gno.land/?path=$p" >&2
    exit 1
  done
}

# The fee for a gas amount at mainnet's price of 1 ugnot per 1,000 gas,
# rounded up and with 10% headroom, since the price rises when blocks are full.
fee() { # <gas>
  echo $(( ($1 * 11 / 10 + 999) / 1000 ))
}

# Gas for a transaction: the chain's own estimate from a free simulation
# ("suggested gas-wanted"), plus 20%, and never less than the given floor.
# A fixed guess is how Register would have run out of gas on mainnet.
gas_for() { # <floor> <gnokey maketx args...>
  local floor="$1" est
  shift
  est="$(gnokey maketx "$@" -simulate only 2>&1 | grep -o 'suggested gas-wanted (gas used + 5%): [0-9]*' | grep -o '[0-9]*$' || true)"
  if [ -n "$est" ] && [ $((est * 6 / 5)) -gt "$floor" ]; then echo $((est * 6 / 5)); else echo "$floor"; fi
}

deploy() { # <package path> <source dir> <gas wanted> <max deposit in ugnot>
  local path="$1" dir="$2" gas="$3" deposit="$4"
  case "$(status "$path")" in
    live) echo "already live: $path"; return 0 ;;
    # Resubmitting a parked package replaces it and starts its review again.
    inert) echo "already submitted, waiting for approval: $path"; return 0 ;;
  esac
  local stage
  stage="$(mktemp -d)"
  # Tests stay home: only the package's own files and gnomod.toml go on chain.
  find "$dir" -maxdepth 1 -type f \( -name '*.gno' ! -name '*_test.gno' ! -name '*_filetest.gno' -o -name 'gnomod.toml' \) -exec cp {} "$stage/" \;
  gas="$(gas_for "$gas" addpkg -pkgpath "$path" -pkgdir "$stage" -gas-fee "$(fee "$gas")ugnot" -gas-wanted "$gas" \
    -max-deposit "${deposit}ugnot" -chainid "$CHAIN" -remote "$REMOTE" "$KEY")"
  echo "deploying $path (gas $gas)"
  gnokey maketx addpkg -pkgpath "$path" -pkgdir "$stage" \
    -gas-fee "$(fee "$gas")ugnot" -gas-wanted "$gas" -max-deposit "${deposit}ugnot" \
    -chainid "$CHAIN" -remote "$REMOTE" -broadcast "$KEY"
  rm -rf "$stage"
}

call() { # <realm> <func> <gas wanted> <args...>
  local realm="$1" fn="$2" gas="$3"
  shift 3
  local args=()
  for a in "$@"; do args+=(-args "$a"); done
  gas="$(gas_for "$gas" call -pkgpath "$realm" -func "$fn" "${args[@]}" -gas-fee "$(fee "$gas")ugnot" -gas-wanted "$gas" \
    -max-deposit 5000000ugnot -chainid "$CHAIN" -remote "$REMOTE" "$KEY")"
  echo "  $realm.$fn (gas $gas)"
  gnokey maketx call -pkgpath "$realm" -func "$fn" "${args[@]}" \
    -gas-fee "$(fee "$gas")ugnot" -gas-wanted "$gas" -max-deposit 5000000ugnot \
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

# 2. The packages in three waves, each after what it imports. Deposits are the
#    testnet's measured storage (vm/qstorage) with room to spare.
P=gno.land/p/nym-noren001
R=gno.land/r/nym-noren001
deploy $P/noren/v3  "$root/gno/p/noren/v3"  150000000 15000000 # imports nothing of ours
deploy $P/blocks/v1 "$root/gno/p/blocks/v1" 60000000  2000000  # imports nothing of ours
wait_live $P/noren/v3 $P/blocks/v1
deploy $P/page/v4   "$root/gno/p/page/v4"   80000000  2000000  # noren
deploy $R/hub/v1    "$root/mainnet/r/hub/v1"  200000000 25000000 # noren, blocks
wait_live $P/page/v4 $R/hub/v1
deploy $R/perks/v1  "$root/mainnet/r/perks/v1" 80000000 3000000 # noren, hub
deploy $R/home      "$root/mainnet/r/home"   80000000  5000000  # blocks, page, hub
wait_live $R/perks/v1 $R/home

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
