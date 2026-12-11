package hub

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	v4 "gno.land/r/nym-noren001/hub/v4"
)

var v4Addr = chain.PackageAddress("gno.land/r/nym-noren001/hub/v4")

// tipV4 has fan pay page on hub/v4. The test VM does not move the envelope,
// so hub/v4 is given the coins the caller attaches.
func tipV4(cur realm, fan, page address, ugnot int64, msg string) {
	testing.SetRealm(testing.NewUserRealm(fan))
	testing.IssueCoins(v4Addr, chain.Coins{{"ugnot", ugnot}})
	testing.SetOriginSend(chain.Coins{{"ugnot", ugnot}})
	v4.Tip(cross(cur), page, msg)
	noSend()
}

// A page that moves here keeps what its visitors see: the supporter count,
// recent support and the visible wishes, with the pinned one still pinned.
// Supporters from before the move are not counted twice; new ones are.
func TestMovedPageKeepsSupportersRecentsAndWall(cur realm, t *testing.T) {
	owner := testutils.TestAddress("mv-owner")
	fan1, fan2, fan3 := testutils.TestAddress("mv-fan1"), testutils.TestAddress("mv-fan2"), testutils.TestAddress("mv-fan3")
	testing.SetRealm(testing.NewUserRealm(owner))
	v4.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	tipV4(cur, fan1, owner, 1_000_000, "first tip")
	tipV4(cur, fan2, owner, 2_000_000, "")
	testing.SetRealm(testing.NewUserRealm(fan1))
	v4.HangEma(cross(cur), owner, "hello from v4")
	testing.SkipHeights(1)
	testing.SetRealm(testing.NewUserRealm(fan3))
	v4.HangEma(cross(cur), owner, "hide me")
	testing.SkipHeights(1)
	testing.SetRealm(testing.NewUserRealm(fan2))
	v4.HangEma(cross(cur), owner, "second wish")
	testing.SetRealm(testing.NewUserRealm(owner))
	v4.PinEma(cross(cur), 1)
	v4.HideEma(cross(cur), 2)
	testing.SkipHeights(5)

	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	v, ok := GetPage(owner.String())
	uassert.True(t, ok)
	uassert.Equal(t, 2, v.Supporters)
	uassert.Equal(t, 2, len(v.Recent))
	uassert.Equal(t, fan2.String(), v.Recent[0].Fan)
	uassert.Equal(t, "first tip", v.Recent[1].Message)
	wall := Ema(owner.String(), 30)
	uassert.Equal(t, 2, len(wall))
	uassert.True(t, wall[0].Pinned)
	uassert.Equal(t, "hello from v4", wall[0].Text)
	for _, e := range wall {
		uassert.NotEqual(t, "hide me", e.Text)
	}
	blocks := PageBlocks(owner.String())
	uassert.True(t, strings.Contains(blocks, "2 supporters so far"))
	uassert.False(t, strings.Contains(blocks, "Be the first"))
	uassert.True(t, strings.Contains(blocks, "hello from v4"))

	// A supporter from before the move tips again: not counted twice.
	testing.SetRealm(testing.NewUserRealm(fan1))
	fund(500_000)
	Tip(cross(cur), owner, "")
	noSend()
	v, _ = GetPage(owner.String())
	uassert.Equal(t, 2, v.Supporters)

	// A new supporter adds one, and taking a pledge back takes it away again.
	fan4 := testutils.TestAddress("mv-fan4")
	testing.SetRealm(testing.NewUserRealm(owner))
	SetGoal(cross(cur), "zine", 50_000_000, 1_000)
	testing.SetRealm(testing.NewUserRealm(fan4))
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	v, _ = GetPage(owner.String())
	uassert.Equal(t, 3, v.Supporters)
	testing.SetRealm(testing.NewUserRealm(owner))
	CancelGoal(cross(cur))
	testing.SetRealm(testing.NewUserRealm(fan4))
	Refund(cross(cur), owner, 1)
	v, _ = GetPage(owner.String())
	uassert.Equal(t, 2, v.Supporters)

	// The owner moderates carried wishes like any other.
	testing.SetRealm(testing.NewUserRealm(owner))
	HideEma(cross(cur), 2)
	for _, e := range Ema(owner.String(), 30) {
		if e.ID == 2 {
			uassert.True(t, e.Hidden)
		}
	}
}

// A fan whose first payment to an earlier hub comes after the move is new to
// the count when they pay here.
func TestSupportAfterTheMoveCounts(cur realm, t *testing.T) {
	owner, late := testutils.TestAddress("mv2-owner"), testutils.TestAddress("mv2-late")
	testing.SetRealm(testing.NewUserRealm(owner))
	v4.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SkipHeights(1)
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SkipHeights(1)
	tipV4(cur, late, owner, 1_000_000, "")
	testing.SetRealm(testing.NewUserRealm(late))
	fund(500_000)
	Tip(cross(cur), owner, "")
	noSend()
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 1, v.Supporters)
}

// A page that never lived on an earlier hub starts empty.
func TestNewPageCarriesNothing(cur realm, t *testing.T) {
	owner := testutils.TestAddress("mv3-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 0, v.Supporters)
	uassert.Equal(t, 0, len(v.Recent))
	uassert.Equal(t, 0, len(Ema(owner.String(), 30)))
	uassert.True(t, strings.Contains(PageBlocks(owner.String()), "Be the first"))
}
