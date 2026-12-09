package escrow

import (
	"chain"
	"chain/banker"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

var self = chain.PackageAddress("gno.land/r/nym-noren001/spike/escrow")

func bal(a address) int64 { return banker.NewReadonlyBanker().GetCoins(a).AmountOf("ugnot") }

// fund prepares a pledge: the test VM does not move the envelope,
// so the escrow is given the coins the fan attaches.
func fund(amt int64) {
	testing.IssueCoins(self, chain.Coins{{"ugnot", amt}})
	testing.SetOriginSend(chain.Coins{{"ugnot", amt}})
}

func TestGoalSucceeds(cur realm, t *testing.T) {
	owner, a, b := testutils.TestAddress("own1"), testutils.TestAddress("fanA"), testutils.TestAddress("fanB")
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginCaller(owner)
	SetGoal(cross(cur), 100, 10)
	testing.SetRealm(testing.NewUserRealm(a))
	testing.SetOriginCaller(a)
	fund(60)
	Pledge(cross(cur), owner)
	testing.SetRealm(testing.NewUserRealm(b))
	testing.SetOriginCaller(b)
	fund(40)
	Pledge(cross(cur), owner)
	testing.SetOriginSend(chain.Coins{})
	uassert.Equal(t, "succeeded", Status(owner.String()))
	testing.SetRealm(testing.NewUserRealm(b))
	testing.SetOriginCaller(b)
	uassert.AbortsWithMessage(t, cur, "refunds open only when a goal is missed", func() { Refund(cross(cur), owner) })
	testing.SetRealm(testing.NewUserRealm(a))
	testing.SetOriginCaller(a)
	uassert.AbortsWithMessage(t, cur, "the goal has not succeeded", func() { Withdraw(cross(cur)) }) // a fan has no goal
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginCaller(owner)
	Withdraw(cross(cur))
	uassert.Equal(t, int64(100), bal(owner))
	uassert.AbortsWithMessage(t, cur, "the goal has not succeeded", func() { Withdraw(cross(cur)) }) // only once
}

func TestGoalFailsAndRefunds(cur realm, t *testing.T) {
	owner, a := testutils.TestAddress("own2"), testutils.TestAddress("fanC")
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginCaller(owner)
	SetGoal(cross(cur), 100, 5)
	testing.SetRealm(testing.NewUserRealm(a))
	testing.SetOriginCaller(a)
	fund(30)
	Pledge(cross(cur), owner)
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(a))
	testing.SetOriginCaller(a)
	uassert.AbortsWithMessage(t, cur, "refunds open only when a goal is missed", func() { Refund(cross(cur), owner) }) // still open
	testing.SkipHeights(6)
	uassert.Equal(t, "failed", Status(owner.String()))
	uassert.AbortsWithMessage(t, cur, "this goal has ended", func() {
		testing.SetRealm(testing.NewUserRealm(a))
		testing.SetOriginCaller(a)
		fund(70)
		Pledge(cross(cur), owner)
	})
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginCaller(owner)
	uassert.AbortsWithMessage(t, cur, "the goal has not succeeded", func() { Withdraw(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(a))
	testing.SetOriginCaller(a)
	Refund(cross(cur), owner)
	uassert.Equal(t, int64(30), bal(a))
	uassert.AbortsWithMessage(t, cur, "nothing to refund", func() { Refund(cross(cur), owner) }) // only once
}

func TestPledgeNeedsWallet(cur realm, t *testing.T) {
	owner := testutils.TestAddress("own3")
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginCaller(owner)
	SetGoal(cross(cur), 10, 5)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	testing.SetOriginSend(chain.Coins{{"ugnot", 5}})
	uassert.AbortsWithMessage(t, cur, "pledges must come straight from a wallet", func() { Pledge(cross(cur), owner) })
}
