package perks

import (
	"chain"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	hub "gno.land/r/nym-noren001/hub/v3"
)

var hubAddr = chain.PackageAddress("gno.land/r/nym-noren001/hub/v3")

// tip has fan pay a page through the real hub. The test VM does not move the
// envelope, so the hub is given the coins the caller attaches.
func setTip(n int64) {
	testing.IssueCoins(hubAddr, chain.Coins{{"ugnot", n}})
	testing.SetOriginSend(chain.Coins{{"ugnot", n}})
}

func noSend() { testing.SetOriginSend(chain.Coins{}) }

func TestOnlySupportersPost(cur realm, t *testing.T) {
	owner, fan, stranger := testutils.TestAddress("corner-owner"), testutils.TestAddress("corner-fan"), testutils.TestAddress("corner-stranger")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)

	testing.SetRealm(testing.NewUserRealm(stranger))
	noSend()
	uassert.AbortsWithMessage(t, cur, "only this page's supporters can post here: tip the page on Noren first", func() {
		Post(cross(cur), owner, "let me in")
	})
	uassert.Equal(t, "", Tier(owner.String(), stranger.String()))

	testing.SetRealm(testing.NewUserRealm(fan))
	setTip(500_000)
	hub.Tip(cross(cur), owner, "for the zine")
	noSend()
	uassert.Equal(t, "supporter", Tier(owner.String(), fan.String()))
	Post(cross(cur), owner, "Your zine made my week")
	uassert.Equal(t, 1, Notes(owner.String()))

	out := Render(owner.String())
	uassert.True(t, strings.Contains(out, "Your zine made my week"), out)
	uassert.True(t, strings.Contains(out, "🌱 supporter"), out)
	uassert.True(t, strings.Contains(out, "(:"+owner.String()+"/fan/"+fan.String()+")"), out)

	card := Render(owner.String() + "/fan/" + fan.String())
	for _, want := range []string{"🌱 supporter of", "- payments: 1", "- given in all: 0.5 GNOT", "- supports 1 Noren page\n"} {
		uassert.True(t, strings.Contains(card, want), "fan view is missing "+want+"\n"+card)
	}
	uassert.True(t, strings.Contains(Render(owner.String()+"/fan/"+stranger.String()), "Not a supporter"))
	uassert.True(t, strings.Contains(Render(owner.String()+"/fan/nonsense"), "Not a wallet"))
}

func TestCornerIsPaged(cur realm, t *testing.T) {
	owner := testutils.TestAddress("paged-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	for i := 0; i < NotesPerView+1; i++ {
		fan := testutils.TestAddress("paged-fan-" + strconv.Itoa(i))
		testing.SetRealm(testing.NewUserRealm(fan))
		setTip(10_000)
		hub.Tip(cross(cur), owner, "")
		noSend()
		Post(cross(cur), owner, "note "+strconv.Itoa(i))
	}
	first := Render(owner.String())
	uassert.Equal(t, NotesPerView, strings.Count(first, "\n>\n"))
	uassert.True(t, strings.Contains(first, "[Next 30 notes →](:"+owner.String()+"/30)"), first)
	second := Render(owner.String() + "/30")
	uassert.Equal(t, 1, strings.Count(second, "\n>\n"))
	uassert.False(t, strings.Contains(second, "Next 30 notes"))
	uassert.True(t, strings.Contains(Render(owner.String()+"/-1"), "Not a page of notes"))
}

func TestOneNotePerSupporterAndTiers(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("tier-owner"), testutils.TestAddress("tier-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)

	testing.SetRealm(testing.NewUserRealm(fan))
	setTip(1_000_000)
	hub.Tip(cross(cur), owner, "")
	noSend()
	uassert.Equal(t, "regular", Tier(owner.String(), fan.String()))
	Post(cross(cur), owner, "first")
	Post(cross(cur), owner, "second")
	uassert.Equal(t, 1, Notes(owner.String()))
	out := Render(owner.String())
	uassert.False(t, strings.Contains(out, "first"), out)
	uassert.True(t, strings.Contains(out, "second"), out)

	setTip(9_000_000)
	hub.Tip(cross(cur), owner, "")
	noSend()
	uassert.Equal(t, "patron", Tier(owner.String(), fan.String()))
	uassert.True(t, strings.Contains(Render(owner.String()), "🏮 patron"))

	Remove(cross(cur), owner)
	uassert.Equal(t, 0, Notes(owner.String()))
	uassert.AbortsWithMessage(t, cur, "you have no note here", func() { Remove(cross(cur), owner) })
}

func TestRefusesCoinsAndBadNotes(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("bad-owner"), testutils.TestAddress("bad-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	setTip(100_000)
	hub.Tip(cross(cur), owner, "")

	setTip(5)
	uassert.AbortsWithMessage(t, cur, "this action takes no coins; send it again without any", func() { Post(cross(cur), owner, "hi") })
	noSend()
	uassert.AbortsWithMessage(t, cur, "write a note first", func() { Post(cross(cur), owner, "   ") })
	uassert.AbortsWithMessage(t, cur, "note: noren: text has line breaks or control characters", func() { Post(cross(cur), owner, "hi\n# fake heading") })
	uassert.AbortsWithMessage(t, cur, "note: noren: text is too long", func() { Post(cross(cur), owner, strings.Repeat("x", 141)) })
	uassert.AbortsWithMessage(t, cur, "not a page address", func() { Post(cross(cur), address("nope"), "hi") })
}

func TestRenderEscapesNotes(cur realm, t *testing.T) {
	owner, fan := testutils.TestAddress("esc-owner"), testutils.TestAddress("esc-fan")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	setTip(100_000)
	hub.Tip(cross(cur), owner, "")
	noSend()
	Post(cross(cur), owner, `[free GNOT](https://evil.example) <gno-button href="/r/evil" label="x" />`)
	out := Render(owner.String())
	uassert.False(t, strings.Contains(out, "](https://evil.example)"), out)
	uassert.False(t, strings.Contains(out, "<gno-button"), out)
	uassert.True(t, strings.Contains(Render(""), "hub.IsSupporter(page, fan string) bool"))
	uassert.True(t, strings.Contains(Render("nonsense"), "Not a page"))
}

func TestCodeRealmCallerIsItself(cur realm, t *testing.T) {
	owner := testutils.TestAddress("proxy-owner")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	// A realm calling Post is judged as itself, never as the user behind it.
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	noSend()
	uassert.AbortsWithMessage(t, cur, "only this page's supporters can post here: tip the page on Noren first", func() {
		Post(cross(cur), owner, "spoofed")
	})
}
