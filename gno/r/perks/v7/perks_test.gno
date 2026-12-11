package perks

import (
	"chain"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
	hub "gno.land/r/nym-noren001/hub/v6"
)

var hubAddr = chain.PackageAddress("gno.land/r/nym-noren001/hub/v6")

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
	uassert.Equal(t, NotesPerView+1, Notes(owner.String()))
	first := Render(owner.String())
	uassert.Equal(t, NotesPerView, strings.Count(first, "\n>\n"))
	i := strings.Index(first, "[Next 30 notes →](:"+owner.String()+"/after/")
	uassert.True(t, i >= 0, first)
	cursor := first[i+len("[Next 30 notes →](:"+owner.String()+"/after/"):]
	cursor = cursor[:strings.Index(cursor, ")")]
	second := Render(owner.String() + "/after/" + cursor)
	uassert.Equal(t, 1, strings.Count(second, "\n>\n"))
	uassert.False(t, strings.Contains(second, "Next 30 notes"))
	// No note is shown twice, none is skipped.
	for j := 0; j < NotesPerView+1; j++ {
		n := "> note " + strconv.Itoa(j) + "\n"
		uassert.Equal(t, 1, strings.Count(first+second, n), "note "+strconv.Itoa(j))
	}
	uassert.True(t, strings.Contains(Render(owner.String()+"/after/nonsense"), "Not a page of notes"))
	uassert.True(t, strings.Contains(Render(owner.String()+"/30"), "Not a page of notes"))
}

// A corner of one page never shows another page's notes, and removing a note
// keeps the count right.
func TestCornersStaySeparate(cur realm, t *testing.T) {
	a, b, fan := testutils.TestAddress("sep-a"), testutils.TestAddress("sep-b"), testutils.TestAddress("sep-fan")
	testing.SetRealm(testing.NewUserRealm(a))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(b))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	for _, page := range []address{a, b} {
		setTip(10_000)
		hub.Tip(cross(cur), page, "")
	}
	noSend()
	Post(cross(cur), a, "for a")
	Post(cross(cur), b, "for b")
	uassert.Equal(t, 1, Notes(a.String()))
	uassert.Equal(t, 1, Notes(b.String()))
	uassert.True(t, strings.Contains(Render(a.String()), "for a"))
	uassert.False(t, strings.Contains(Render(a.String()), "for b"))
	Post(cross(cur), a, "for a, again")
	uassert.Equal(t, 1, Notes(a.String()))
	Remove(cross(cur), a)
	uassert.Equal(t, 0, Notes(a.String()))
	uassert.True(t, strings.Contains(Render(a.String()), "No notes yet"))
	uassert.Equal(t, 1, Notes(b.String()))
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
	// The corner shows the tier the note was written at; posting again brings it up to date.
	uassert.True(t, strings.Contains(Render(owner.String()), "🌸 regular"))
	Post(cross(cur), owner, "third")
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

// perks/v7 (audit PAGE-11): the owner takes a note down; nobody else can.
func TestOwnerHidesNotes(cur realm, t *testing.T) {
	owner, fan, stranger := testutils.TestAddress("hide-owner"), testutils.TestAddress("hide-fan"), testutils.TestAddress("hide-stranger")
	testing.SetRealm(testing.NewUserRealm(owner))
	hub.OpenPage(cross(cur), "matcha", 1_000_000, "", true)
	testing.SetRealm(testing.NewUserRealm(fan))
	setTip(100_000)
	hub.Tip(cross(cur), owner, "")
	noSend()
	Post(cross(cur), owner, "rude note")
	uassert.Equal(t, 1, Notes(owner.String()))

	// A stranger's Hide works on their own (empty) corner only.
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "that wallet has no note in your corner", func() { Hide(cross(cur), fan) })
	uassert.Equal(t, 1, Notes(owner.String()))

	testing.SetRealm(testing.NewUserRealm(owner))
	Hide(cross(cur), fan)
	uassert.Equal(t, 0, Notes(owner.String()))
	uassert.False(t, strings.Contains(Render(owner.String()), "rude note"))
}
