package tiphub

import (
	"chain"
	"chain/banker"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var cur realm

func TestTipForwardsToOwner(cur realm, t *testing.T) {
	fan := testutils.TestAddress("fan")
	owner := testutils.TestAddress("owner")
	hub := chain.PackageAddress("gno.land/r/nym-noren001/spike/tiphub")
	// The test VM does not move the envelope, so give the hub the coins the fan attached.
	testing.IssueCoins(hub, chain.Coins{{"ugnot", 5_000_000}})
	testing.SetRealm(testing.NewUserRealm(fan))
	testing.SetOriginCaller(fan)
	testing.SetOriginSend(chain.Coins{{"ugnot", 5_000_000}})

	Tip(cross(cur), owner)

	got := banker.NewReadonlyBanker().GetCoins(owner).AmountOf("ugnot")
	uassert.Equal(t, int64(5_000_000), got)
	uassert.Equal(t, int64(0), banker.NewReadonlyBanker().GetCoins(hub).AmountOf("ugnot"))
	uassert.Equal(t, int64(5_000_000), Total(owner.String()))
	uassert.Equal(t, "**Tips so far:** 5000000 ugnot", PageBlocks(owner.String()))
}

func TestTipRejectsCodeRealm(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	testing.SetOriginSend(chain.Coins{{"ugnot", 1}})
	uassert.AbortsWithMessage(t, cur, "tips must come straight from a wallet", func() {
		Tip(cross(cur), testutils.TestAddress("owner"))
	})
}

func TestTipRejectsZero(cur realm, t *testing.T) {
	fan := testutils.TestAddress("fan2")
	testing.SetRealm(testing.NewUserRealm(fan))
	testing.SetOriginSend(chain.Coins{})
	uassert.AbortsWithMessage(t, cur, "attach ugnot to tip", func() {
		Tip(cross(cur), testutils.TestAddress("owner"))
	})
}
