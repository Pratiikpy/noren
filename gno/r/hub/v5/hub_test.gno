package hub

import (
	"chain"
	"chain/banker"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

// Tests switch the caller with testing.SetRealm in the test body itself: the
// realm it sets belongs to the calling frame, so a helper cannot do it.

var hubAddr = chain.PackageAddress("gno.land/r/nym-noren001/hub/v5")

func bal(a address) int64 { return banker.NewReadonlyBanker().GetCoins(a).AmountOf("ugnot") }

// fund prepares a payment of n ugnot. The test VM does not move the
// envelope, so the hub is given the coins the caller attaches.
func fund(n int64) {
	testing.IssueCoins(hubAddr, chain.Coins{{"ugnot", n}})
	testing.SetOriginSend(chain.Coins{{"ugnot", n}})
}

func noSend() { testing.SetOriginSend(chain.Coins{}) }

// heldTotal is what the hub should hold: pledges not yet paid out or refunded.
func heldTotal() int64 {
	total := int64(0)
	st.goals.Iterate("", "", func(_ string, v any) bool {
		total += held(v.(*goal))
		return false
	})
	return total
}

func TestOpenPage(cur realm, t *testing.T) {
	owner := testutils.TestAddress("open-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "noren: unknown tip unit", func() { OpenPage(cross(cur), "caviar", 1_000_000, "", true) })
	uassert.AbortsWithMessage(t, cur, "the amount must be at least 0.01 GNOT", func() { OpenPage(cross(cur), "matcha", 9_999, "", true) })
	uassert.AbortsWithMessage(t, cur, "thank-you note: noren: text has line breaks or control characters", func() {
		OpenPage(cross(cur), "matcha", 1_000_000, "hi\n# fake", true)
	})
	OpenPage(cross(cur), "matcha", 1_000_000, "Thanks! *you* rock", true)
	v, ok := GetPage(owner.String())
	uassert.True(t, ok)
	uassert.Equal(t, "matcha", v.Unit)
	uassert.Equal(t, `Thanks\! \*you\* rock`, v.Thanks)
	OpenPage(cross(cur), "ramen", 2_000_000, "", false)
	v, _ = GetPage(owner.String())
	uassert.Equal(t, "ramen", v.Unit)
	uassert.Equal(t, int64(2_000_000), v.PriceUgnot)
	uassert.False(t, v.Listed)
	uassert.False(t, HasPage(testutils.TestAddress("nobody").String()))
}

func TestTip(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("tip-owner"), testutils.TestAddress("tip-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)

	testing.SetRealm(testing.NewUserRealm(fan))
	fund(3_000_000)
	Tip(cross(cur), owner, "For the *tablet*! <gno-button href=\"/r/evil\" label=\"x\" />")
	noSend()
	uassert.Equal(t, int64(3_000_000), bal(owner))
	uassert.True(t, IsSupporter(owner.String(), fan.String()))
	count, total, _ := Support(owner.String(), fan.String())
	uassert.Equal(t, 1, count)
	uassert.Equal(t, int64(3_000_000), total)
	pages := SupportedPages(fan.String())
	uassert.Equal(t, 1, len(pages))
	uassert.Equal(t, owner.String(), pages[0])

	// A second tip from the same fan adds to the record, not to the count.
	fund(1_000_000)
	Tip(cross(cur), owner, "")
	noSend()
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 1, v.Supporters)
	uassert.Equal(t, int64(4_000_000), v.TippedUgnot)
	uassert.Equal(t, 2, len(v.Recent))
	uassert.False(t, strings.Contains(v.Recent[1].Message, "<gno-button"), "message was not escaped: "+v.Recent[1].Message)

	blocks := PageBlocks(owner.String())
	uassert.False(t, strings.Contains(strings.ReplaceAll(blocks, `\<`, ""), `<gno-button href="/r/evil`), "hostile message rendered")
	uassert.True(t, strings.Contains(blocks, "func=Tip&amp;page="+owner.String()), "tip link missing: "+blocks)
	uassert.True(t, strings.Contains(blocks, ".send=3000000ugnot"), "×3 amount missing")
}

func TestTipRefusals(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("ref-owner"), testutils.TestAddress("ref-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "dango", 1_000_000, "", true)
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "you cannot pay your own page", func() { Tip(cross(cur), owner, "") })

	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	uassert.AbortsWithMessage(t, cur, "payments must come straight from a wallet", func() { Tip(cross(cur), owner, "") })

	testing.SetRealm(testing.NewUserRealm(fan))
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+testutils.TestAddress("none").String(), func() {
		Tip(cross(cur), testutils.TestAddress("none"), "")
	})
	noSend()
	uassert.AbortsWithMessage(t, cur, "attach ugnot, and only ugnot", func() { Tip(cross(cur), owner, "") })
	fund(9_999)
	uassert.AbortsWithMessage(t, cur, "the amount must be at least 0.01 GNOT", func() { Tip(cross(cur), owner, "") })
	testing.SetOriginSend(chain.Coins{{"ugnot", 1_000_000}, {"foo", 1}})
	uassert.AbortsWithMessage(t, cur, "attach ugnot, and only ugnot", func() { Tip(cross(cur), owner, "") })
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "message: noren: text is too long", func() { Tip(cross(cur), owner, strings.Repeat("a", 121)) })
	noSend()
}

func TestGoalSucceedsAndOverfunds(cur realm, t *testing.T) {
	owner, a, b := testutils.TestAddress("g1-owner"), testutils.TestAddress("g1-a"), testutils.TestAddress("g1-b")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	uassert.AbortsWithMessage(t, cur, "a goal lasts between 100 and 3,600,000 blocks", func() { SetGoal(cross(cur), "Tablet", 5_000_000, 10) })
	SetGoal(cross(cur), "New *tablet*", 5_000_000, 200)
	uassert.AbortsWithMessage(t, cur, "finish the current goal first", func() { SetGoal(cross(cur), "Another", 5_000_000, 200) })
	uassert.AbortsWithMessage(t, cur, "the goal has not reached its target", func() { Withdraw(cross(cur)) })

	testing.SetRealm(testing.NewUserRealm(a))
	fund(3_000_000)
	Pledge(cross(cur), owner, 1, "go!")
	testing.SetRealm(testing.NewUserRealm(b))
	fund(4_000_000)
	Pledge(cross(cur), owner, 1, "")
	// Reaching the target does not close pledges before the deadline.
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	uassert.Equal(t, int64(5_000_000), PledgeOf(owner.String(), 1, b.String()))
	g, _ := GetGoal(owner.String(), 1)
	uassert.Equal(t, "succeeded", g.Status)
	uassert.Equal(t, int64(8_000_000), g.RaisedUgnot)
	uassert.Equal(t, heldTotal(), int64(8_000_000))
	uassert.AbortsWithMessage(t, cur, "refunds open only when a goal is missed, cancelled or never withdrawn", func() { Refund(cross(cur), owner, 1) })

	testing.SetRealm(testing.NewUserRealm(a))
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+a.String(), func() { Withdraw(cross(cur)) }) // a fan cannot withdraw a page's goal
	testing.SetRealm(testing.NewUserRealm(owner))
	before := bal(owner)
	Withdraw(cross(cur))
	uassert.Equal(t, before+8_000_000, bal(owner))
	uassert.AbortsWithMessage(t, cur, "the goal has not reached its target", func() { Withdraw(cross(cur)) })
	g, _ = GetGoal(owner.String(), 1)
	uassert.Equal(t, "withdrawn", g.Status)
	testing.SetRealm(testing.NewUserRealm(a))
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "this page has no open goal", func() { Pledge(cross(cur), owner, 1, "") })
	noSend()
	// A new goal can start once the last one is withdrawn.
	testing.SetRealm(testing.NewUserRealm(owner))
	SetGoal(cross(cur), "Zine", 2_000_000, 300)
}

func TestGoalFailsAndRefunds(cur realm, t *testing.T) {
	owner, a, b := testutils.TestAddress("g2-owner"), testutils.TestAddress("g2-a"), testutils.TestAddress("g2-b")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Lens", 10_000_000, 100)
	testing.SetRealm(testing.NewUserRealm(a))
	fund(2_000_000)
	Pledge(cross(cur), owner, 1, "")
	testing.SetRealm(testing.NewUserRealm(b))
	fund(3_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	uassert.AbortsWithMessage(t, cur, "refunds open only when a goal is missed, cancelled or never withdrawn", func() { Refund(cross(cur), owner, 1) })
	testing.SkipHeights(101)
	g, _ := GetGoal(owner.String(), 1)
	uassert.Equal(t, "failed", g.Status)
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "this page has no open goal", func() { Pledge(cross(cur), owner, 1, "") })
	noSend()
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "the goal has not reached its target", func() { Withdraw(cross(cur)) })

	held := heldTotal()
	testing.SetRealm(testing.NewUserRealm(a))
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, int64(2_000_000), bal(a))
	uassert.AbortsWithMessage(t, cur, "you have nothing to take back from this goal", func() { Refund(cross(cur), owner, 1) })
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("g2-stranger")))
	uassert.AbortsWithMessage(t, cur, "you have nothing to take back from this goal", func() { Refund(cross(cur), owner, 1) })
	testing.SetRealm(testing.NewUserRealm(b))
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, int64(3_000_000), bal(b))
	uassert.Equal(t, held-5_000_000, heldTotal())
	g, _ = GetGoal(owner.String(), 1)
	uassert.Equal(t, int64(5_000_000), g.RefundedUgnot)
	// Every pledge is back, so the page no longer offers to take one back (A7).
	out := PageBlocks(owner.String())
	uassert.True(t, strings.Contains(out, "This goal closed without reaching its target. Every pledge has been taken back."), out)
	uassert.False(t, strings.Contains(out, "Take my pledge back"), out)
}

func TestCancelGoal(cur realm, t *testing.T) {
	owner, a := testutils.TestAddress("g3-owner"), testutils.TestAddress("g3-a")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Mic", 10_000_000, 500)
	testing.SetRealm(testing.NewUserRealm(a))
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+a.String(), func() { CancelGoal(cross(cur)) }) // a fan cannot cancel a page's goal
	testing.SetRealm(testing.NewUserRealm(owner))
	CancelGoal(cross(cur))
	testing.SetRealm(testing.NewUserRealm(a))
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, int64(1_000_000), bal(a))
}

func TestFrozenStopsNewGoalsOnly(cur realm, t *testing.T) {
	owner, a := testutils.TestAddress("fz-owner"), testutils.TestAddress("fz-a")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Desk", 10_000_000, 100)
	testing.SetRealm(testing.NewUserRealm(a))
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()

	uassert.AbortsWithMessage(t, cur, "only the hub admin can do this", func() { SetFrozen(cross(cur), true) })
	testing.SetRealm(testing.NewUserRealm(st.admin))
	SetFrozen(cross(cur), true)
	uassert.True(t, Frozen())

	testing.SkipHeights(101)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "this version of the hub takes no new goals; use the newer one", func() { SetGoal(cross(cur), "Next", 1_000_000, 200) })
	uassert.AbortsWithMessage(t, cur, "this version of the hub takes no new paid links; use the newer one", func() {
		SetPaidLink(cross(cur), "zine", "Zine", 1_000_000, strings.Repeat("a", 64))
	})
	// Held pledges still come back while frozen.
	testing.SetRealm(testing.NewUserRealm(a))
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, int64(1_000_000), bal(a))

	testing.SetRealm(testing.NewUserRealm(st.admin))
	SetFrozen(cross(cur), false)
}

func TestPaidLinks(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("pl-owner"), testutils.TestAddress("pl-fan")
	hash := strings.Repeat("ab", 32)
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "coffee", 1_000_000, "", true)
	uassert.AbortsWithMessage(t, cur, "a paid link id uses a-z, 0-9 and -, up to 24 characters", func() { SetPaidLink(cross(cur), "Bad ID", "x", 1_000_000, hash) })
	uassert.AbortsWithMessage(t, cur, "secretHash must be 64 lowercase hex characters", func() { SetPaidLink(cross(cur), "sheet", "x", 1_000_000, "https://secret") })
	SetPaidLink(cross(cur), "sheet", "Commission sheet", 2_000_000, hash)

	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "attach exactly the link's price", func() { Unlock(cross(cur), owner, "sheet", hash) })
	fund(2_000_000)
	// The buyer pays only for the link they saw: a changed hash is refused.
	uassert.AbortsWithMessage(t, cur, "this paid link changed since you opened it; reload the page", func() { Unlock(cross(cur), owner, "sheet", strings.Repeat("ef", 32)) })
	Unlock(cross(cur), owner, "sheet", hash)
	uassert.Equal(t, int64(2_000_000), bal(owner))
	uassert.True(t, HasUnlocked(owner.String(), "sheet", fan.String()))
	uassert.False(t, HasUnlocked(owner.String(), "sheet", owner.String()))
	fund(2_000_000)
	uassert.AbortsWithMessage(t, cur, "you have already unlocked this link", func() { Unlock(cross(cur), owner, "sheet", hash) })
	noSend()
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 1, v.PaidLinks[0].Unlocks)
	uassert.True(t, IsSupporter(owner.String(), fan.String()))
	// The URL is never on chain; only its hash is.
	uassert.False(t, strings.Contains(PageBlocks(owner.String()), "https://"))

	testing.SetRealm(testing.NewUserRealm(owner))
	RemovePaidLink(cross(cur), "sheet")
	v, _ = GetPage(owner.String())
	uassert.Equal(t, 0, len(v.PaidLinks))
}

func TestReactions(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("rx-owner"), testutils.TestAddress("rx-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	React(cross(cur), owner, "sakura")
	React(cross(cur), owner, "party")
	uassert.AbortsWithMessage(t, cur, "you have already reacted with sakura", func() { React(cross(cur), owner, "sakura") })
	uassert.AbortsWithMessage(t, cur, "unknown reaction; use sakura, sparkle, matcha or party", func() { React(cross(cur), owner, "skull") })
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 1, v.Reactions[0])
	uassert.Equal(t, 0, v.Reactions[1])
	uassert.Equal(t, 1, v.Reactions[3])
}

func TestEmaWall(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("em-owner"), testutils.TestAddress("em-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	HangEma(cross(cur), owner, "Can't wait for the *zine*!")
	uassert.AbortsWithMessage(t, cur, "you just hung a wish here; wait a few blocks", func() { HangEma(cross(cur), owner, "again") })
	uassert.AbortsWithMessage(t, cur, "wish: noren: text is empty", func() { HangEma(cross(cur), owner, " ") })
	es := Ema(owner.String(), 10)
	uassert.Equal(t, 1, len(es))
	uassert.Equal(t, `Can't wait for the \*zine\*\!`, es[0].Text)

	testing.SetRealm(testing.NewUserRealm(owner))
	PinEma(cross(cur), 1)
	HideEma(cross(cur), 1)
	es = Ema(owner.String(), 10)
	uassert.True(t, es[0].Pinned)
	uassert.True(t, es[0].Hidden)
	HideEma(cross(cur), 1)
	testing.SetRealm(testing.NewUserRealm(fan))
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+fan.String(), func() { PinEma(cross(cur), 1) })

	// The wall keeps the newest 100 wishes; pinned ones stay. The fan tips
	// first, so the open wall's one-per-window limit does not apply.
	fund(10_000)
	Tip(cross(cur), owner, "")
	noSend()
	for i := 0; i < 130; i++ {
		testing.SkipHeights(EmaCooldownBlocks)
		HangEma(cross(cur), owner, "wish")
	}
	p := getPage(owner.String())
	uassert.True(t, p.emaFirst > 0, "old chunks were not dropped")
	kept := 0
	st.ema.Iterate("e/"+owner.String()+"/", "e/"+owner.String()+"/~", func(_ string, _ any) bool {
		kept++
		return false
	})
	uassert.True(t, kept <= EmaChunks, "too many chunks kept")
	es = Ema(owner.String(), 100)
	uassert.Equal(t, 1, es[0].ID) // the pinned first wish is still shown
	uassert.True(t, es[0].Pinned)
	// It can still be hidden after its chunk left the wall.
	testing.SetRealm(testing.NewUserRealm(owner))
	HideEma(cross(cur), 1)
	es = Ema(owner.String(), 100)
	uassert.True(t, es[0].Hidden)
}

func TestWishlist(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("wl-owner"), testutils.TestAddress("wl-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	uassert.AbortsWithMessage(t, cur, "each wish is: name, icon, cost", func() { SetWishes(cross(cur), "Brush pens") })
	uassert.AbortsWithMessage(t, cur, "unknown wish icon", func() { SetWishes(cross(cur), "Brush pens\tBAD ICON\t1000000") })
	SetWishes(cross(cur), "Brush pens\tbrush\t3000000\nZine printing\tbook\t5000000")
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(4_000_000)
	Tip(cross(cur), owner, "")
	noSend()
	v, _ := GetPage(owner.String())
	uassert.Equal(t, int64(3_000_000), v.Wishes[0].CoveredUgnot)
	uassert.Equal(t, int64(1_000_000), v.Wishes[1].CoveredUgnot)
}

func TestNonPayingCallsRefuseCoins(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("nc-owner"), testutils.TestAddress("nc-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Desk", 10_000_000, 100)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	msg := "this action takes no coins; send it again without any"
	uassert.AbortsWithMessage(t, cur, msg, func() { React(cross(cur), owner, "sakura") })
	uassert.AbortsWithMessage(t, cur, msg, func() { HangEma(cross(cur), owner, "hi") })
	uassert.AbortsWithMessage(t, cur, msg, func() { Refund(cross(cur), owner, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { OpenPage(cross(cur), "matcha", 1_000_000, "", true) })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, msg, func() { Withdraw(cross(cur)) })
	uassert.AbortsWithMessage(t, cur, msg, func() { CancelGoal(cross(cur)) })
	noSend()
}

func TestGoalShowsBackers(cur realm, t *testing.T) {
	owner, a, b := testutils.TestAddress("bk-owner"), testutils.TestAddress("bk-a"), testutils.TestAddress("bk-b")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Camera", 20_000_000, 200)
	testing.SetRealm(testing.NewUserRealm(a))
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	fund(2_000_000)
	Pledge(cross(cur), owner, 1, "")
	testing.SetRealm(testing.NewUserRealm(b))
	fund(2_500_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	g, _ := GetGoal(owner.String(), 1)
	uassert.Equal(t, 2, g.Backers)
	uassert.Equal(t, int64(3_000_000), g.LargestUgnot)
	uassert.True(t, strings.Contains(PageBlocks(owner.String()), "2 backers · largest pledge 3 GNOT"))
}

func TestReaddedPaidLinkStartsFresh(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("ra-owner"), testutils.TestAddress("ra-fan")
	hash := strings.Repeat("cd", 32)
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetPaidLink(cross(cur), "pack", "Brush pack", 1_000_000, hash)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	Unlock(cross(cur), owner, "pack", hash)
	noSend()
	uassert.True(t, HasUnlocked(owner.String(), "pack", fan.String()))
	testing.SetRealm(testing.NewUserRealm(owner))
	// Editing keeps unlocks.
	SetPaidLink(cross(cur), "pack", "Brush pack v2", 1_500_000, hash)
	uassert.True(t, HasUnlocked(owner.String(), "pack", fan.String()))
	// Removing and re-adding the id starts a new link.
	RemovePaidLink(cross(cur), "pack")
	SetPaidLink(cross(cur), "pack", "Different pack", 1_000_000, hash)
	uassert.False(t, HasUnlocked(owner.String(), "pack", fan.String()))
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	Unlock(cross(cur), owner, "pack", hash)
	noSend()
	uassert.True(t, HasUnlocked(owner.String(), "pack", fan.String()))
}

// The admin role moves in two steps, so a mistyped address never locks the hub.
func TestAdminHandover(cur realm, t *testing.T) {
	old, next, other := st.admin, testutils.TestAddress("next-admin"), testutils.TestAddress("not-admin")
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, "only the hub admin can do this", func() { ProposeAdmin(cross(cur), next) })
	testing.SetRealm(testing.NewUserRealm(old))
	ProposeAdmin(cross(cur), next)
	uassert.Equal(t, old.String(), Admin())
	uassert.Equal(t, next.String(), PendingAdmin())
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsWithMessage(t, cur, "the admin role was not offered to you", func() { AcceptAdmin(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(next))
	AcceptAdmin(cross(cur))
	uassert.Equal(t, next.String(), Admin())
	uassert.Equal(t, "", PendingAdmin())
	// Give it back the same way; proposing the current admin withdraws an offer.
	ProposeAdmin(cross(cur), old)
	testing.SetRealm(testing.NewUserRealm(old))
	AcceptAdmin(cross(cur))
	ProposeAdmin(cross(cur), other)
	ProposeAdmin(cross(cur), old)
	uassert.Equal(t, "", PendingAdmin())
	uassert.Equal(t, old.String(), Admin())
}

func TestNameLookups(t *testing.T) {
	uassert.Equal(t, "", AddressOf("nym-nobody001"))
	uassert.Equal(t, "", NameOf(testutils.TestAddress("no-name").String()))
	uassert.Equal(t, "", NameOf("not-an-address"))
}

func TestRenderPaths(cur realm, t *testing.T) {
	owner := testutils.TestAddress("rd-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "onigiri", 500_000, "", true)
	uassert.True(t, strings.Contains(Render(""), "# 暖簾 Noren hub"))
	uassert.True(t, strings.Contains(Render("page/"+owner.String()), "Buy me a onigiri"))
	uassert.True(t, strings.Contains(Render("page/not-an-address"), "Nothing here"))
	uassert.True(t, strings.Contains(Render("seals/"+owner.String()), "No seals yet"))
	uassert.True(t, strings.Contains(Render("elsewhere"), "Nothing here"))
	uassert.Equal(t, "0.5", gnot(500_000))
	uassert.Equal(t, "2", gnot(2_000_000))
	uassert.Equal(t, "0.000001", gnot(1))
	street, _ := Street(0, 50)
	uassert.True(t, len(street) > 0)
}

func TestStreetPagesAndSkipsUnlisted(cur realm, t *testing.T) {
	// Five pages, the middle ones unlisted; a page size of 2 walks them all.
	listedAt := []bool{true, false, false, true, true}
	for i, listed := range listedAt {
		testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("street" + strconv.Itoa(i))))
		OpenPage(cross(cur), "matcha", 1_000_000, "", listed)
	}
	seen := map[string]bool{}
	cursor, calls := 0, 0
	for {
		page, next := Street(cursor, 2)
		for _, v := range page {
			uassert.False(t, seen[v.Owner], "a page was returned twice")
			seen[v.Owner] = true
		}
		calls++
		if next == 0 || calls > 50 {
			break
		}
		cursor = next
	}
	for i, listed := range listedAt {
		uassert.Equal(t, listed, seen[testutils.TestAddress("street"+strconv.Itoa(i)).String()])
	}
}

// Many fresh wallets cannot flush a wall quickly: non-supporters share a
// budget per window, supporters skip it, and the owner can close the wall.
func TestEmaWallResistsFloods(cur realm, t *testing.T) {
	owner := testutils.TestAddress("flood-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)

	for i := 0; i < EmaOpenPerWindow; i++ {
		testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("flood-" + strconv.Itoa(i))))
		HangEma(cross(cur), owner, "spam")
	}
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("flood-extra")))
	uassert.AbortsWithMessage(t, cur, "this wall has had many new visitors; try again in a few minutes, or support the page to skip the wait", func() {
		HangEma(cross(cur), owner, "one more")
	})

	// A supporter is not held up by the strangers' budget.
	fan := testutils.TestAddress("flood-fan")
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(10_000)
	Tip(cross(cur), owner, "")
	noSend()
	HangEma(cross(cur), owner, "a real wish")

	// The budget comes back after the window.
	testing.SkipHeights(EmaOpenWindowBlocks)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("flood-extra")))
	HangEma(cross(cur), owner, "later")
	uassert.Equal(t, EmaOpenPerWindow+2, len(Ema(owner.String(), 100)))
}

func TestSupportersOnlyWall(cur realm, t *testing.T) {
	owner, fan, stranger := testutils.TestAddress("so-owner"), testutils.TestAddress("so-fan"), testutils.TestAddress("so-stranger")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	fund(5)
	uassert.AbortsWithMessage(t, cur, "this action takes no coins; send it again without any", func() { SetEmaWall(cross(cur), true) })
	noSend()
	SetEmaWall(cross(cur), true)
	v, _ := GetPage(owner.String())
	uassert.True(t, v.EmaSupportersOnly)
	uassert.True(t, strings.Contains(PageBlocks(owner.String()), "Only this page's supporters can hang wishes here."))

	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "only this page's supporters can hang wishes here", func() { HangEma(cross(cur), owner, "hi") })
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+stranger.String(), func() { SetEmaWall(cross(cur), false) })

	testing.SetRealm(testing.NewUserRealm(fan))
	fund(10_000)
	Tip(cross(cur), owner, "")
	noSend()
	HangEma(cross(cur), owner, "supporter wish")
	uassert.Equal(t, 1, len(Ema(owner.String(), 10)))

	// The owner can always write on their own wall.
	testing.SetRealm(testing.NewUserRealm(owner))
	HangEma(cross(cur), owner, "thank you all")
	uassert.Equal(t, 2, len(Ema(owner.String(), 10)))

	testing.SetRealm(testing.NewUserRealm(owner))
	SetEmaWall(cross(cur), false)
	testing.SetRealm(testing.NewUserRealm(stranger))
	HangEma(cross(cur), owner, "open again")
	v, _ = GetPage(owner.String())
	uassert.False(t, v.EmaSupportersOnly)
}

// On gnoweb a paid link is never a bare payment: it opens the Noren site,
// which checks the link can be delivered before the buyer pays.
func TestPaidLinksUnlockOnTheSite(cur realm, t *testing.T) {
	owner := testutils.TestAddress("site-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetPaidLink(cross(cur), "pack", "Brush pack", 500_000, strings.Repeat("ab", 32))

	out := PageBlocks(owner.String())
	uassert.False(t, strings.Contains(out, "func=Unlock"), out)
	uassert.True(t, strings.Contains(out, "Paid links are unlocked from the page on the Noren site."), out)

	uassert.AbortsWithMessage(t, cur, "only the hub admin can do this", func() { ProposeSite(cross(cur), "https://noren.example") })
	uassert.AbortsWithMessage(t, cur, "only the hub admin can do this", func() { ClearSite(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(st.admin))
	for _, bad := range []string{"", "http://noren.example", "https://noren.example/", "https://", "https://a b.example", "https://" + strings.Repeat("a", MaxSiteURL)} {
		uassert.AbortsContains(t, cur, "site", func() { ProposeSite(cross(cur), bad) })
	}
	ProposeSite(cross(cur), "https://noren.example")
	// Nothing changes yet, and every page with paid links says what is coming.
	uassert.Equal(t, "", Site())
	url, at := PendingSite()
	uassert.Equal(t, "https://noren.example", url)
	out = PageBlocks(owner.String())
	uassert.True(t, strings.Contains(out, "The Noren site address for paid links changes to https://noren\\.example at block "+strconv.FormatInt(at, 10)), out)
	uassert.False(t, strings.Contains(out, "Unlock on Noren"), out)
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("anyone")))
	uassert.AbortsContains(t, cur, "applies from block", func() { ApplySite(cross(cur)) })
	testing.SkipHeights(SiteDelayBlocks)
	ApplySite(cross(cur))
	uassert.Equal(t, "https://noren.example", Site())
	out = PageBlocks(owner.String())
	uassert.False(t, strings.Contains(out, "func=Unlock"), out)
	uassert.True(t, strings.Contains(out, `<gno-button href="https://noren.example/`+owner.String()+`?unlock=pack" label="Unlock on Noren" />`), out)
	// Clearing is immediate, and drops any proposal.
	testing.SetRealm(testing.NewUserRealm(st.admin))
	ProposeSite(cross(cur), "https://other.example")
	ClearSite(cross(cur))
	uassert.Equal(t, "", Site())
	url, _ = PendingSite()
	uassert.Equal(t, "", url)
	uassert.AbortsWithMessage(t, cur, "no site address is waiting", func() { ApplySite(cross(cur)) })
}

// One stranger cannot use up the open wall's budget on their own.
func TestOneOpenWishPerWalletPerWindow(cur realm, t *testing.T) {
	owner, stranger := testutils.TestAddress("pw-owner"), testutils.TestAddress("pw-stranger")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(stranger))
	HangEma(cross(cur), owner, "first")
	testing.SkipHeights(EmaCooldownBlocks)
	uassert.AbortsWithMessage(t, cur, "you can hang one wish here every few minutes; support the page to skip the wait", func() {
		HangEma(cross(cur), owner, "second")
	})
	// Others still can, and so can the same wallet after the window.
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("pw-other")))
	HangEma(cross(cur), owner, "another visitor")
	testing.SkipHeights(EmaOpenWindowBlocks)
	testing.SetRealm(testing.NewUserRealm(stranger))
	HangEma(cross(cur), owner, "later")
	uassert.Equal(t, 3, len(Ema(owner.String(), 10)))
	p := getPage(owner.String())
	uassert.True(t, len(p.emaOpenLog) <= EmaOpenPerWindow)
}

// A goal that reached its target but is never withdrawn does not hold its
// pledges for ever: after the grace period backers take them back.
func TestUnclaimedGoalRefunds(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("uc-owner"), testutils.TestAddress("uc-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Brushes", 100_000, 200)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(150_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	g, _ := GetGoal(owner.String(), 1)
	uassert.Equal(t, "succeeded", g.Status)
	testing.SkipHeights(200 + WithdrawGraceBlocks)
	uassert.AbortsWithMessage(t, cur, "refunds open only when a goal is missed, cancelled or never withdrawn", func() { Refund(cross(cur), owner, 1) })
	testing.SkipHeights(1)
	g, _ = GetGoal(owner.String(), 1)
	uassert.Equal(t, "unclaimed", g.Status)
	uassert.True(t, strings.Contains(PageBlocks(owner.String()), "This goal reached its target but was never withdrawn. Backers:"))
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "the goal has not reached its target", func() { Withdraw(cross(cur)) })
	// The owner can start a new goal; the old one stays refundable.
	SetGoal(cross(cur), "Paper", 100_000, 200)
	testing.SetRealm(testing.NewUserRealm(fan))
	before := bal(fan)
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, before+150_000, bal(fan))
	uassert.Equal(t, heldTotal(), bal(hubAddr)-bal(hubAddr)+heldTotal())
}

// A closed goal on gnoweb shows no countdown, and a take-back button only
// while pledges are held (A7).
func TestClosedGoalRender(cur realm, t *testing.T) {
	owner := testutils.TestAddress("cg-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "Nothing yet", 1_000_000, 200)
	CancelGoal(cross(cur))
	out := PageBlocks(owner.String())
	uassert.True(t, strings.Contains(out, "This goal was cancelled. Nobody had pledged."), out)
	uassert.False(t, strings.Contains(out, "Take my pledge back"), out)
	uassert.False(t, strings.Contains(out, "blocks left"), out)
}

// The card other realms show is the owner's, checked like the home page.
func TestCard(cur realm, t *testing.T) {
	owner := testutils.TestAddress("card-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "there is no Noren page for "+owner.String(), func() {
		SetCard(cross(cur), "Hana", "", "", "matcha", "")
	})
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	uassert.Equal(t, "", Card(owner.String()))
	uassert.AbortsContains(t, cur, "social", func() { SetCard(cross(cur), "Hana", "", "", "matcha", "github\thttps://evil.example") })
	uassert.AbortsContains(t, cur, "name", func() { SetCard(cross(cur), "", "", "", "matcha", "") })
	fund(5)
	uassert.AbortsWithMessage(t, cur, "this action takes no coins; send it again without any", func() { SetCard(cross(cur), "Hana", "", "", "matcha", "") })
	noSend()
	SetCard(cross(cur), "Hana $GNOT", "Tiny gnomes", "", "matcha", "github\thttps://github.com/hana")
	c := Card(owner.String())
	for _, want := range []string{"<gno-frame>", "**Hana \\$GNOT** · 抹茶", "Tiny gnomes", "[![GitHub]", "[Visit the page](/u/" + owner.String() + ")"} {
		uassert.True(t, strings.Contains(c, want), "card misses "+want+":\n"+c)
	}
	uassert.Equal(t, c, Render("card/"+owner.String()))
}

// hub/v5 (ADR-38) -----------------------------------------------------------

// A pledge names its goal: one meant for a goal the owner replaced is refused.
func TestPledgeNamesItsGoal(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-goal-owner"), testutils.TestAddress("v5-goal-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "first", 5_000_000, 1_000)
	CancelGoal(cross(cur))
	SetGoal(cross(cur), "second", 10_000, 1_000)

	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	uassert.AbortsWithMessage(t, cur, "this goal is no longer the page's open goal; nothing was sent", func() { Pledge(cross(cur), owner, 1, "") })
	Pledge(cross(cur), owner, 2, "")
	noSend()
	uassert.Equal(t, int64(1_000_000), PledgeOf(owner.String(), 2, fan.String()))
}

// Support is money the page kept: a pledge taken back removes the seal and the
// supporter status it gave, unless the fan paid the page in other ways.
func TestRefundedPledgeIsNoLongerSupport(cur realm, t *testing.T) {
	owner := testutils.TestAddress("v5-ref-owner")
	onlyPledged, alsoTipped := testutils.TestAddress("v5-ref-a"), testutils.TestAddress("v5-ref-b")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "zine", 50_000_000, 1_000)
	before := Totals().Supports

	testing.SetRealm(testing.NewUserRealm(onlyPledged))
	fund(2_000_000)
	Pledge(cross(cur), owner, 1, "")
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	testing.SetRealm(testing.NewUserRealm(alsoTipped))
	fund(500_000)
	Tip(cross(cur), owner, "")
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	uassert.True(t, IsSupporter(owner.String(), onlyPledged.String()))
	uassert.Equal(t, before+2, Totals().Supports)

	testing.SetRealm(testing.NewUserRealm(owner))
	CancelGoal(cross(cur))
	testing.SetRealm(testing.NewUserRealm(onlyPledged))
	Refund(cross(cur), owner, 1)
	testing.SetRealm(testing.NewUserRealm(alsoTipped))
	Refund(cross(cur), owner, 1)

	uassert.False(t, IsSupporter(owner.String(), onlyPledged.String()))
	uassert.Equal(t, 0, len(SupportedPages(onlyPledged.String())))
	n, total, _ := Support(owner.String(), alsoTipped.String())
	uassert.Equal(t, 1, n)
	uassert.Equal(t, int64(500_000), total)
	v, _ := GetPage(owner.String())
	uassert.Equal(t, 1, v.Supporters)
	uassert.Equal(t, before+1, Totals().Supports)
}

// A goal whose backers have not taken their pledges back stays listed, with
// its refund line, after the owner opens a new goal.
func TestSettlingGoalsStayListed(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-set-owner"), testutils.TestAddress("v5-set-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "old goal", 50_000_000, 1_000)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	testing.SetRealm(testing.NewUserRealm(owner))
	CancelGoal(cross(cur))
	SetGoal(cross(cur), "new goal", 50_000_000, 1_000)

	v, _ := GetPage(owner.String())
	uassert.Equal(t, 2, v.Goal.ID)
	uassert.Equal(t, 1, len(v.Settling))
	uassert.Equal(t, 1, v.Settling[0].ID)
	blocks := PageBlocks(owner.String())
	uassert.True(t, strings.Contains(blocks, "old goal (earlier goal)"))
	uassert.True(t, strings.Contains(blocks, "func=Refund"))

	testing.SetRealm(testing.NewUserRealm(fan))
	Refund(cross(cur), owner, 1)
	v, _ = GetPage(owner.String())
	uassert.Equal(t, 0, len(v.Settling))
}

// The site proposal can be withdrawn without touching the live site.
func TestCancelSite(cur realm, t *testing.T) {
	admin := address(Admin())
	testing.SetRealm(testing.NewUserRealm(admin))
	ProposeSite(cross(cur), "https://noren.example")
	testing.SkipHeights(SiteDelayBlocks + 1)
	ApplySite(cross(cur))
	ProposeSite(cross(cur), "https://elsewhere.example")
	CancelSite(cross(cur))
	uassert.Equal(t, "https://noren.example", Site())
	uassert.AbortsWithMessage(t, cur, "no site change is waiting", func() { CancelSite(cross(cur)) })
	other := testutils.TestAddress("v5-not-admin")
	testing.SetRealm(testing.NewUserRealm(other))
	uassert.AbortsContains(t, cur, "admin", func() { CancelSite(cross(cur)) })
	testing.SetRealm(testing.NewUserRealm(admin))
	ClearSite(cross(cur))
}

// The wish cooldown holds however many other wishes arrive in between.
func TestEmaCooldownIsPerWallet(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-cool-owner"), testutils.TestAddress("v5-cool-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(100_000)
	Tip(cross(cur), owner, "")
	noSend()
	HangEma(cross(cur), owner, "first")
	for i := 0; i < 25; i++ {
		other := testutils.TestAddress("v5-cool-" + strconv.Itoa(i))
		testing.SetRealm(testing.NewUserRealm(other))
		fund(100_000)
		Tip(cross(cur), owner, "")
		noSend()
		HangEma(cross(cur), owner, "busy")
	}
	testing.SetRealm(testing.NewUserRealm(fan))
	uassert.AbortsWithMessage(t, cur, "you just hung a wish here; wait a few blocks", func() { HangEma(cross(cur), owner, "again") })
}

// The wishlist fills from tips; paid-link sales do not count toward it.
func TestWishlistFillsFromTipsOnly(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-wish-owner"), testutils.TestAddress("v5-wish-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetWishes(cross(cur), "brushes\tgift\t2000000")
	SetPaidLink(cross(cur), "zine", "Zine", 1_000_000, strings.Repeat("a", 64))
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(1_000_000)
	Unlock(cross(cur), owner, "zine", strings.Repeat("a", 64))
	fund(500_000)
	Tip(cross(cur), owner, "")
	noSend()
	v, _ := GetPage(owner.String())
	uassert.Equal(t, int64(500_000), v.Wishes[0].CoveredUgnot)
}

// Running totals move with payments, and the street reports only goals that
// still take pledges.
func TestTotalsAndStreetGoals(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-tot-owner"), testutils.TestAddress("v5-tot-fan")
	before := Totals()
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "tablet", 1_000_000, 200)
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(300_000)
	Tip(cross(cur), owner, "")
	fund(1_000_000)
	Pledge(cross(cur), owner, 1, "")
	noSend()
	after := Totals()
	uassert.Equal(t, before.Pages+1, after.Pages)
	uassert.Equal(t, before.SentUgnot+300_000, after.SentUgnot)
	uassert.Equal(t, before.HeldUgnot+1_000_000, after.HeldUgnot)
	uassert.Equal(t, heldTotal(), after.HeldUgnot)

	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SkipHeights(201)
	Withdraw(cross(cur))
	uassert.Equal(t, before.HeldUgnot, Totals().HeldUgnot)
	uassert.Equal(t, before.SentUgnot+1_300_000, Totals().SentUgnot)
	list, _ := Street(0, 50)
	for _, s := range list {
		if s.Owner == owner.String() {
			uassert.False(t, s.HasGoal)
		}
	}
}

// Backers who never take their pledges back cannot stop the owner opening
// goals: the list keeps the newest MaxSettling, and older goals stay refundable.
func TestSettlingListIsBoundedAndNeverBlocks(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("v5-cap-owner"), testutils.TestAddress("v5-cap-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	for i := 1; i <= MaxSettling+2; i++ {
		testing.SetRealm(testing.NewUserRealm(owner))
		SetGoal(cross(cur), "goal "+strconv.Itoa(i), 50_000_000, 1_000)
		testing.SetRealm(testing.NewUserRealm(fan))
		fund(10_000)
		Pledge(cross(cur), owner, i, "")
		noSend()
		testing.SetRealm(testing.NewUserRealm(owner))
		CancelGoal(cross(cur))
	}
	SetGoal(cross(cur), "still possible", 50_000_000, 1_000)
	v, _ := GetPage(owner.String())
	uassert.Equal(t, MaxSettling, len(v.Settling))
	uassert.Equal(t, 3, v.Settling[0].ID)
	testing.SetRealm(testing.NewUserRealm(fan))
	before := bal(fan)
	Refund(cross(cur), owner, 1)
	uassert.Equal(t, before+10_000, bal(fan))
}
