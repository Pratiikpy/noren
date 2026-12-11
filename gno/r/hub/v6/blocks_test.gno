package hub

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/nym-noren001/blocks/v1"
)

// blocks/v1 hides a page's blocks by the headings this hub draws (audit
// PAGE-3). This runs it over this hub's real PageBlocks and SealsOf, so a
// heading that changes here can never silently un-hide a block: hiding each
// key removes exactly that block and keeps every other one, and the tip
// buttons always stay.
func TestBlocksFilterFollowsThisHubsHeadings(cur realm, t *testing.T) {
	owner, fan, other := testutils.TestAddress("bf-owner"), testutils.TestAddress("bf-fan"), testutils.TestAddress("bf-other")
	testing.SetRealm(testing.NewUserRealm(other))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(owner))
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	SetGoal(cross(cur), "zine", 50_000_000, 1_000)
	SetWishes(cross(cur), "brushes\tgift\t2000000")
	fund(100_000)
	Tip(cross(cur), other, "") // the owner supports another page, so the page has seals
	noSend()
	testing.SetRealm(testing.NewUserRealm(fan))
	fund(100_000)
	Tip(cross(cur), owner, "thanks")
	noSend()
	HangEma(cross(cur), owner, "a wish")
	React(cross(cur), owner, "sakura")

	md := PageBlocks(owner.String()) + "\n" + SealsOf(owner.String())
	marks := map[string]string{
		blocks.Goal:       "### 🎯 ",
		blocks.Wishlist:   "### 🎁 Wishlist",
		blocks.Supporters: "### 🌸 Recent supporters",
		blocks.Reactions:  "func=React",
		blocks.Ema:        "### 絵馬 Ema wall",
		blocks.Seals:      "### 応援 Seals",
	}
	for _, k := range blocks.Keys() {
		uassert.True(t, strings.Contains(md, marks[k]), "the page draws "+k)
	}
	for _, k := range blocks.Keys() {
		out := blocks.Filter(md, k)
		uassert.False(t, strings.Contains(out, marks[k]), "hiding "+k+" removes it")
		for _, o := range blocks.Keys() {
			if o != k {
				uassert.True(t, strings.Contains(out, marks[o]), "hiding "+k+" keeps "+o)
			}
		}
		uassert.True(t, strings.Contains(out, "func=Tip"), "hiding "+k+" keeps the tip buttons")
	}
}
