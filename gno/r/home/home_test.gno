package home

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/nym-noren001/noren/v0"
)

func TestInitContent(t *testing.T) {
	n, b, a, th, l := Fields()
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
		Publish(cross(cur), "Eve", "", "", "", "")
	})
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/evil/proxy"))
	uassert.AbortsWithMessage(t, cur, "only the page owner can edit this page", func() { Set(cross(cur), "name", "Eve") })
}

func TestPublishAndRender(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	Publish(cross(cur), "Hana Mori", "Illustrator of tiny gnomes.", "", "matcha",
		"Sticker shop\thttps://example.com/shop\nSpeedpaints\thttps://youtube.com/@hana")
	out := Render("")
	for _, want := range []string{"# Hana Mori", "Illustrator of tiny gnomes", `label="Sticker shop"`, `href="https://youtube.com/@hana"`, "This page has not opened its Noren tips yet"} {
		uassert.True(t, strings.Contains(out, want), "page is missing "+want)
	}
	uassert.True(t, strings.Contains(Card(), "**Hana Mori**"))
	uassert.True(t, strings.Contains(Card(), "(/u/nym-noren001)"))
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
	uassert.AbortsWithMessage(t, cur, "theme: noren: unknown curtain", func() { Publish(cross(cur), "After", "", "", "neon", "") })
	uassert.True(t, strings.Contains(Render(""), "# Before"))
}

func TestManifestTracksFields(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(owner))
	Set(cross(cur), "name", "One")
	m1 := Manifest()
	Set(cross(cur), "name", "Two")
	m2 := Manifest()
	uassert.NotEqual(t, m1, m2)
	uassert.Equal(t, 5, len(strings.Split(strings.TrimSpace(m2), "\n")))
	uassert.True(t, strings.HasPrefix(m2, "name "))
}

func TestEditForm(cur realm, t *testing.T) {
	out := Render("edit")
	uassert.True(t, strings.Contains(out, `<gno-form exec="Set">`))
	uassert.True(t, strings.Contains(out, `<gno-select name="key" value="links" />`))
}

func TestSizedAvatar(t *testing.T) {
	cases := []struct{ in, want string }{
		{"https://avatars.githubusercontent.com/u/1?v=4", "https://avatars.githubusercontent.com/u/1?v=4&s=128"},
		{"https://avatars.githubusercontent.com/u/1", "https://avatars.githubusercontent.com/u/1?s=128"},
		{"https://avatars.githubusercontent.com/u/1?s=999&v=4", "https://avatars.githubusercontent.com/u/1?v=4&s=128"},
		{"https://i.imgur.com/abc1234.png", "https://i.imgur.com/abc1234t.png"},
		{"https://i.imgur.com/a/album.png", "https://i.imgur.com/a/album.png"},
		{"https://i.imgur.com/abc1234.png?x=1", "https://i.imgur.com/abc1234.png?x=1"},
		{"ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi", "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"},
		{"", ""},
	}
	for _, c := range cases {
		if got := sizedAvatar(c.in); got != c.want {
			t.Errorf("sizedAvatar(%q) = %q, want %q", c.in, got, c.want)
		}
	}
	// A sized URL still passes the package's avatar check.
	for _, c := range cases {
		if err := noren.CheckAvatar(sizedAvatar(c.in)); err != nil {
			t.Errorf("CheckAvatar(%q): %v", sizedAvatar(c.in), err)
		}
	}
}
