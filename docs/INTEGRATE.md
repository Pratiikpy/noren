# Give Noren supporters a perk in your realm

Every Noren page records its supporters on chain, in the Noren hub. Any realm can import the hub and check, with no server and no API key, whether a wallet supports a page, how much it has given, and which pages it supports. Use it for a members' channel, a discount, early access, a badge, a vote weight, or anything else you want to give the people who back a creator.

## The reads

```go
import hub "gno.land/r/nym-noren001/hub/v4"

// Has fan ever tipped, pledged to, or unlocked a paid link on page?
hub.IsSupporter(page, fan string) bool

// How many payments, how much in all (ugnot), and the block of the first one.
hub.Support(page, fan string) (count int, totalUgnot int64, firstHeight int64)

// Every page fan supports (their 応援 seals).
hub.SupportedPages(fan string) []string

// The page's card: photo, name, curtain, bio, social logos and a link to
// the page, as markdown ready to show. "" until the owner sets it.
hub.Card(page string) string
```

`page` and `fan` are g1 addresses as strings. These are plain read functions: calling them from your realm runs them in the hub's realm and reads its state; they cannot change anything. A first payment of at least 0.01 GNOT is what makes a wallet a supporter, so being one costs something real.

## A complete example

[`r/nym-noren001/perks/v4`](https://onyx.testnets.gno.land/r/nym-noren001/perks/v4) is a supporters' corner: the supporters of any Noren page can leave one note in that page's corner, shown with their tier. The whole gate is one line:

```go
func Post(cur realm, page address, text string) {
	refuseCoins(0, cur)
	fan := callerOf(0, cur)
	if !hub.IsSupporter(page.String(), fan.String()) {
		panic("only this page's supporters can post here: tip the page on Noren first")
	}
	// ... store the note
}
```

and tiers come from `Support`:

```go
func Tier(page, fan string) string {
	count, total, _ := hub.Support(page, fan)
	switch {
	case count == 0:
		return ""
	case total >= 10_000_000: // 10 GNOT
		return "patron"
	case total >= 1_000_000 || count >= 3:
		return "regular"
	default:
		return "supporter"
	}
}
```

Source: [`gno/r/perks/v4/perks.gno`](../gno/r/perks/v4/perks.gno), with tests that open a page, tip it through the real hub and check every rule ([`perks_test.gno`](../gno/r/perks/v4/perks_test.gno)). It shows 30 notes a view, read with a cursor, so a corner costs the same to render however many supporters post, and every corner shares one tree, so a supporter's first note on a page costs about 1.3 KB of storage (0.13 GNOT), not a new tree.

## Getting the caller right

Take the fan's address from your crossing function's own `cur`, as above, and never from `unsafe.PreviousRealm()` or `OriginCaller()`:

```go
func callerOf(_ int, rlm realm) address {
	if !rlm.IsCurrent() {
		panic("invalid realm")
	}
	return rlm.Previous().Address()
}
```

If another realm calls your function, the caller is that realm, not the user behind it, so a proxy realm can't borrow a supporter's standing. The example's tests check this.

## Try a read now

Any of the reads can be asked of the testnet without deploying anything:

```sh
gnokey query vm/qeval -remote https://rpc.onyx.testnets.gno.land:443 \n  -data 'gno.land/r/nym-noren001/hub/v4.IsSupporter("<page owner g1 address>","<fan g1 address>")'
```

In your own package, import the hub in the `.gno` file and run `gno mod tidy` so `gnomod.toml` picks it up.

## Versions

Onyx is a testnet and can be reset; after a reset the same paths are deployed again, and a mainnet path will be listed here when there is one.


Noren's hub is versioned by path, and a deployed version never changes: `hub/v4` on the gno.land testnet answers these reads for as long as it exists. A later hub version keeps the same reads with the same meaning (ADR-25), so moving your import is a one-line change. Pin the version you import. `hub/v4` also counts supporters from `hub/v3`, so a fan who supported a page before the move still counts (ADR-33).
