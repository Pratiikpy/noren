package page

import (
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/nym-noren001/noren/v0"
)

var (
	owner    = testutils.TestAddress("page-owner")
	stranger = testutils.TestAddress("page-stranger")
)

func newPage() *Page {
	p := New(owner, "gno.land/r/nym-hanamori001/home", "Hana", "Illustrator.", "", "sakura", "Shop\thttps://example.com/shop")
	return &p
}

func TestNewChecksEverything(cur realm, t *testing.T) {
	p := newPage()
	n, b, a, th, l := p.Fields()
	uassert.Equal(t, "Hana", n)
	uassert.Equal(t, "Illustrator.", b)
	uassert.Equal(t, "", a)
	uassert.Equal(t, "sakura", th)
	uassert.Equal(t, "Shop\thttps://example.com/shop", l)
	uassert.Equal(t, "nym-hanamori001", p.Namespace())
	uassert.PanicsWithMessage(t, cur, "theme: noren: unknown curtain", func() { New(owner, "gno.land/r/x/home", "n", "", "", "neon", "") })
	uassert.PanicsWithMessage(t, cur, "page: invalid realm path", func() { New(owner, "gno.land/p/x/home", "n", "", "", "sakura", "") })
	uassert.PanicsWithMessage(t, cur, "page: invalid owner address", func() { New(address("nope"), "gno.land/r/x/home", "n", "", "", "sakura", "") })
}

func TestOnlyOwnerEdits(cur realm, t *testing.T) {
	p := newPage()
	uassert.PanicsWithMessage(t, cur, ErrNotOwner, func() { p.Set(stranger, "name", "Eve") })
	uassert.PanicsWithMessage(t, cur, ErrNotOwner, func() { p.Publish(stranger, "Eve", "", "", "sakura", "") })
	n, _, _, _, _ := p.Fields()
	uassert.Equal(t, "Hana", n)
	p.Set(owner, "name", "Hana Mori")
	n, _, _, _, _ = p.Fields()
	uassert.Equal(t, "Hana Mori", n)
}

func TestPublishIsAllOrNothing(cur realm, t *testing.T) {
	p := newPage()
	uassert.PanicsWithMessage(t, cur, "links: noren: links must be http:// or https:// addresses", func() {
		p.Publish(owner, "New name", "New bio", "", "matcha", "Bad\tjavascript:alert(1)")
	})
	n, b, _, th, _ := p.Fields()
	uassert.Equal(t, "Hana", n)
	uassert.Equal(t, "Illustrator.", b)
	uassert.Equal(t, "sakura", th)
	p.Publish(owner, "Hana Mori", "Tiny gnomes.", "", "matcha", "")
	n, b, _, th, _ = p.Fields()
	uassert.Equal(t, "Hana Mori", n)
	uassert.Equal(t, "matcha", th)
}

func TestManifestTracksFields(t *testing.T) {
	p := newPage()
	m1 := p.Manifest()
	uassert.Equal(t, len(noren.SlotKeys()), strings.Count(m1, "\n"))
	p.Set(owner, "bio", "changed")
	uassert.NotEqual(t, m1, p.Manifest())
}

func TestRenderAndForms(t *testing.T) {
	p := newPage()
	out := p.Render("BLOCKS")
	uassert.True(t, strings.Contains(out, "Hana"))
	uassert.True(t, strings.Contains(out, "BLOCKS"))
	uassert.True(t, strings.Contains(p.EditForm(), `<gno-form exec="Set">`))
	uassert.True(t, strings.Contains(p.Card(), "/u/nym-hanamori001"))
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
		uassert.Equal(t, c.want, SizedAvatar(c.in))
		uassert.NoError(t, noren.CheckAvatar(SizedAvatar(c.in)))
	}
}
