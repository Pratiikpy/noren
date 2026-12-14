# Noren on gno.land mainnet

Mainnet (`gnoland-1`) is a fresh chain, so Noren goes there as a clean set:
the shared packages unchanged, and a hub with no earlier hubs to ask or carry
from (ADR-41).

| Package | Source | Notes |
|---|---|---|
| `gno.land/p/nym-noren001/noren/v3` | `gno/p/noren/v3` | same code as on the testnet |
| `gno.land/p/nym-noren001/page/v4` | `gno/p/page/v4` | same |
| `gno.land/p/nym-noren001/blocks/v1` | `gno/p/blocks/v1` | same |
| `gno.land/r/nym-noren001/hub/v1` | `mainnet/r/hub/v1` | hub/v6 without the carry or the lookups into testnet hubs; every count is its own |
| `gno.land/r/nym-noren001/perks/v1` | `mainnet/r/perks/v1` | perks/v7 on the mainnet hub |
| `gno.land/r/nym-noren001/home` | `mainnet/r/home` | Noren's own page |

## Check before deploying

```sh
bash scripts/mainnet-workspace.sh   # assembles .work/mainnet
```

Then run `gno lint .` and `gno test .` in each package folder of
`.work/mainnet`, with the toolchain mainnet runs (v1.8.0). All six pass.

## Deploy

1. Fund the deployer, `g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d`, with about
   40 GNOT. Measured on the testnet, storage deposits come to about 35 GNOT
   (100 ugnot per byte) and fees to about 1 GNOT (1 ugnot per 1,000 gas).
2. Use a gnokey from gno v1.8.0, the release mainnet runs:
   `go install github.com/gnolang/gno/gno.land/cmd/gnokey@v1.8.0`.
3. Add the deployer key to gnokey: `gnokey add noren-deployer --recover`, and
   enter its mnemonic.
4. Run `bash scripts/deploy-mainnet.sh noren-deployer`. It registers
   `nym-noren001` (free), deploys the six packages in order, waits for each to
   go live, and opens Noren's page on the hub. Running it again skips what is
   already done.

## Then

- The app: `NEXT_PUBLIC_CHAIN_ID=gnoland-1`, `NEXT_PUBLIC_RPC_URL=https://rpc.gno.land:443`,
  `NEXT_PUBLIC_GNOWEB_URL=https://gno.land`,
  `NEXT_PUBLIC_HUB_PATH=gno.land/r/nym-noren001/hub/v1`,
  `NEXT_PUBLIC_PREVIOUS_HUB_PATHS=` (set and empty: no earlier hubs).
- The site address, proposed on the hub with `ProposeSite`, applies two days
  later with `ApplySite`.
