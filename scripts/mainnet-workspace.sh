#!/usr/bin/env bash
# Assembles the mainnet package set in one workspace (.work/mainnet): the
# shared packages from gno/p, which are chain-agnostic, and the mainnet-only
# realms from mainnet/r (ADR-41). Prints the workspace path.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
ws="$root/.work/mainnet"
rm -rf "$ws"
mkdir -p "$ws/p" "$ws/r"
for pkg in noren/v3 page/v4 blocks/v1; do
  mkdir -p "$ws/p/$(dirname "$pkg")"
  cp -r "$root/gno/p/$pkg" "$ws/p/$pkg"
done
cp -r "$root/mainnet/r/." "$ws/r/"
# The vendored dependencies (scripts/sync-deps.py), as the main workspace uses them.
cp -r "$root/gno/vendor" "$ws/vendor"
touch "$ws/gnowork.toml"
echo "$ws"
