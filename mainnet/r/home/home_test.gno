package home

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"
)

func TestInitContent(t *testing.T) {
	n, b, a, th, l, so, la := pg.Fields()
	uassert.Equal(t, "", so)
	uassert.Equal(t, "", la)
	uassert.Equal(t, "Noren 暖簾", n)
	uassert.True(t, b != "")
	uassert.Equal(t, "", a)
	uassert.Equal(t, "sakura", th)
	uassert.True(t, strings.HasPrefix(l, "Noren hub\t"))
}

func TestOnlyOwnerEdits(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("stranger")))
	uassert.AbortsWithMessage(t, cur, "only the page owner can edit this page", func() { Set(cross(cur), "name", "Eve") })
	uassert.AbortsWithMessage(t, cur, "only the page owner can edit this page", func() {
		Publish(cross(cur), "Eve", "", "", "", "", "", "")
	})
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	uassert.AbortsWithMessage(t, cur, "only the page owner can edit this page", func() { Set(cross(cur), "name", "Eve") })
}

func TestPublishAndRender(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	Publish(cross(cur), "Hana Mori", "Illustrator of tiny gnomes.", "", "matcha",
		"Sticker shop\thttps://example.com/shop\nSpeedpaints\thttps://youtube.com/@hana\tVideos\t\nOld zine\thttps://example.com/zine\t\tarchived",
		"github\thttps://github.com/hana", "stack")
	out := Render("")
	for _, want := range []string{"# Hana Mori", "Illustrator of tiny gnomes", `label="Sticker shop"`, `href="https://youtube.com/@hana"`, "This page has not opened its Noren tips yet"} {
		uassert.True(t, strings.Contains(out, want), "page is missing "+want)
	}
	uassert.True(t, strings.Contains(out, "### Videos"))
	uassert.True(t, !strings.Contains(out, "Old zine"))
	uassert.True(t, strings.Contains(out, "[![GitHub]"))
	uassert.True(t, strings.Contains(Card(), "**Hana Mori**"))
	uassert.True(t, strings.Contains(pg.Card(), "(/u/nym-noren001)"))
}

func TestFieldValidation(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "name: noren: text is empty", func() { Set(cross(cur), "name", "") })
	uassert.AbortsWithMessage(t, cur, "theme: noren: unknown curtain", func() { Set(cross(cur), "theme", "neon") })
	uassert.AbortsWithMessage(t, cur, "avatar: noren: photos must be ipfs://, an SVG data URI, or a GitHub or imgur image", func() {
		Set(cross(cur), "avatar", "https://evil.example/a.png")
	})
	uassert.AbortsWithMessage(t, cur, "links: noren: links must be http:// or https:// addresses", func() {
		Set(cross(cur), "links", "x\tjavascript:alert(1)")
	})
	uassert.AbortsWithMessage(t, cur, "owner: noren: unknown page field", func() { Set(cross(cur), "owner", "g1x") })
	// A failed Publish changes nothing.
	Set(cross(cur), "name", "Before")
	uassert.AbortsWithMessage(t, cur, "theme: noren: unknown curtain", func() { Publish(cross(cur), "After", "", "", "neon", "", "", "") })
	uassert.True(t, strings.Contains(Render(""), "# Before"))
}

func TestEditForm(cur realm, t *testing.T) {
	out := Render("edit")
	uassert.True(t, strings.Contains(out, `<gno-form exec="Set">`))
	uassert.True(t, strings.Contains(out, `<gno-select name="key" value="links" />`))
}

func TestHiddenBlocks(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(testutils.TestAddress("stranger")))
	uassert.AbortsWithMessage(t, cur, "only the page owner can edit this page", func() { SetBlocks(cross(cur), "ema") })
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "blocks: blocks: unknown block", func() { SetBlocks(cross(cur), "tips") })
	SetBlocks(cross(cur), "ema,reacts")
	uassert.Equal(t, "ema,reacts", hide)
	SetBlocks(cross(cur), "")
	uassert.Equal(t, "", hide)
}
