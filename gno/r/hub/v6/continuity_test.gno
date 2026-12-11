package hub

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	prev "gno.land/r/nym-noren001/hub/v5"
)

// A fan who supported a page on hub/v5 is still its supporter here: perks,
// the open wall's exemption and the seal carry across the move (ADR-33, ADR-40).
func TestSupportersCarryFromV5(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("cv-owner"), testutils.TestAddress("cv-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	prev.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	OpenPage(cross(cur), "matcha", 1_000_000, "", true)

	testing.SetRealm(testing.NewUserRealm(fan))
	testing.IssueCoins(chain.PackageAddress("gno.land/r/nym-noren001/hub/v5"), chain.Coins{{"ugnot", 300_000}})
	testing.SetOriginSend(chain.Coins{{"ugnot", 300_000}})
	prev.Tip(cross(cur), owner, "")
	noSend()

	uassert.True(t, IsSupporter(owner.String(), fan.String()))
	n, total, first := Support(owner.String(), fan.String())
	uassert.Equal(t, 1, n)
	uassert.Equal(t, int64(300_000), total)
	uassert.True(t, first > 0)
	uassert.Equal(t, 1, len(SupportedPages(fan.String())))
	uassert.True(t, strings.Contains(SealsOf(fan.String()), "応援"))

	// A tip here too: counted once per page, totals added.
	fund(200_000)
	Tip(cross(cur), owner, "")
	noSend()
	n, total, _ = Support(owner.String(), fan.String())
	uassert.Equal(t, 2, n)
	uassert.Equal(t, int64(500_000), total)
	uassert.Equal(t, 1, len(SupportedPages(fan.String())))

	// The open wall treats them as a supporter: no one-per-window limit.
	HangEma(cross(cur), owner, "one")
	testing.SkipHeights(EmaCooldownBlocks)
	HangEma(cross(cur), owner, "two")
}
