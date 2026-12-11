package page

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
	"gno.land/p/nt/uassert/v0"

	"gno.land/p/nym-noren001/noren/v3"
)

var (
	owner    = testutils.TestAddress("page-owner")
	stranger = testutils.TestAddress("page-stranger")
)

func newPage() *Page {
	p := New(owner, "gno.land/r/nym-hanamori001/home", "Hana", "Illustrator.", "", "sakura", "Shop\thttps://example.com/shop", "github\thttps://github.com/hana", "cards")
	return &p
}

func TestNewChecksEverything(cur realm, t *testing.T) {
	p := newPage()
	n, b, a, th, l, so, la := p.Fields()
	uassert.Equal(t, "Hana", n)
	uassert.Equal(t, "Illustrator.", b)
	uassert.Equal(t, "", a)
	uassert.Equal(t, "sakura", th)
	uassert.Equal(t, "Shop\thttps://example.com/shop", l)
	uassert.Equal(t, "github\thttps://github.com/hana", so)
	uassert.Equal(t, "cards", la)
	uassert.Equal(t, "nym-hanamori001", p.Namespace())
	uassert.PanicsWithMessage(t, cur, "theme: noren: unknown curtain", func() { New(owner, "gno.land/r/x/home", "n", "", "", "neon", "", "", "") })
	uassert.PanicsWithMessage(t, cur, "page: invalid realm path", func() { New(owner, "gno.land/p/x/home", "n", "", "", "sakura", "", "", "") })
	uassert.PanicsWithMessage(t, cur, "page: invalid owner address", func() { New(address("nope"), "gno.land/r/x/home", "n", "", "", "sakura", "", "", "") })
}

func TestOnlyOwnerEdits(cur realm, t *testing.T) {
	p := newPage()
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, ErrNotOwner, func() {
		func(cur realm) { p.Set(0, cur, "name", "Eve") }(cross(cur))
	})
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, ErrNotOwner, func() {
		func(cur realm) { p.Publish(0, cur, "Eve", "", "", "sakura", "", "", "") }(cross(cur))
	})
	n, _, _, _, _, _, _ := p.Fields()
	uassert.Equal(t, "Hana", n)
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Set(0, cur, "name", "Hana Mori") }(cross(cur))
	n, _, _, _, _, _, _ = p.Fields()
	uassert.Equal(t, "Hana Mori", n)
}

// A realm value that is not the live cur (one kept from an earlier call, or
// a Previous()) is refused, so an owner's realm value cannot be replayed.
func TestRefusesAStaleRealm(cur realm, t *testing.T) {
	p := newPage()
	var kept realm
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { kept = cur }(cross(cur))
	testing.SetRealm(testing.NewUserRealm(stranger))
	uassert.AbortsWithMessage(t, cur, "invalid realm", func() {
		func(cur realm) { p.Set(0, kept, "name", "Eve") }(cross(cur))
	})
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "invalid realm", func() {
		func(cur realm) { p.Set(0, cur.Previous(), "name", "Eve") }(cross(cur))
	})
	n, _, _, _, _, _, _ := p.Fields()
	uassert.Equal(t, "Hana", n)
}

func TestPublishIsAllOrNothing(cur realm, t *testing.T) {
	p := newPage()
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "links: noren: links must be http:// or https:// addresses", func() {
		func(cur realm) {
			p.Publish(0, cur, "New name", "New bio", "", "matcha", "Bad\tjavascript:alert(1)", "", "")
		}(cross(cur))
	})
	n, b, _, th, _, _, la := p.Fields()
	uassert.Equal(t, "cards", la)
	uassert.Equal(t, "Hana", n)
	uassert.Equal(t, "Illustrator.", b)
	uassert.Equal(t, "sakura", th)
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Publish(0, cur, "Hana Mori", "Tiny gnomes.", "", "matcha", "", "", "minimal") }(cross(cur))
	n, b, _, th, _, _, la = p.Fields()
	uassert.Equal(t, "minimal", la)
	uassert.Equal(t, "Hana Mori", n)
	uassert.Equal(t, "matcha", th)
}

func TestManifestTracksFields(cur realm, t *testing.T) {
	p := newPage()
	m1 := p.Manifest()
	uassert.Equal(t, len(noren.SlotKeys()), strings.Count(m1, "\n"))
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Set(0, cur, "bio", "changed") }(cross(cur))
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

func TestSetSocialAndLayout(cur realm, t *testing.T) {
	p := newPage()
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Set(0, cur, "layout", "split") }(cross(cur))
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Set(0, cur, "social", "x\thttps://x.com/hana") }(cross(cur))
	_, _, _, _, _, so, la := p.Fields()
	uassert.Equal(t, "x\thttps://x.com/hana", so)
	uassert.Equal(t, "split", la)
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "layout: noren: unknown layout", func() {
		func(cur realm) { p.Set(0, cur, "layout", "tiles") }(cross(cur))
	})
	testing.SetRealm(testing.NewUserRealm(owner))
	uassert.AbortsWithMessage(t, cur, "social: noren: that address is not on this site", func() {
		func(cur realm) { p.Set(0, cur, "social", "github\thttps://evil.example") }(cross(cur))
	})
	if !strings.Contains(p.Manifest(), "social ") || !strings.Contains(p.Manifest(), "layout ") {
		t.Errorf("manifest misses the new fields:\n%s", p.Manifest())
	}
	if !strings.Contains(p.Card(), "[![X]") || !strings.Contains(p.Render(""), "<gno-columns>") {
		t.Errorf("card or split layout not drawn")
	}
}

func TestEditsRefuseCoins(cur realm, t *testing.T) {
	p := newPage()
	testing.SetRealm(testing.NewUserRealm(owner))
	testing.SetOriginSend(chain.Coins{{"ugnot", 5}})
	uassert.AbortsWithMessage(t, cur, ErrCoins, func() {
		func(cur realm) { p.Set(0, cur, "name", "Coins") }(cross(cur))
	})
	testing.SetOriginSend(chain.Coins{})
	testing.SetRealm(testing.NewUserRealm(owner))
	func(cur realm) { p.Set(0, cur, "name", "No coins") }(cross(cur))
	n, _, _, _, _, _, _ := p.Fields()
	uassert.Equal(t, "No coins", n)
}

// page/v4 (audit PAGE-10): gnoweb's edit form sends CRLF and cannot type a
// tab, so links and social links may use " | " between fields.
func TestEditFormValues(t *testing.T) {
	links := formValue(noren.SlotLinks, "Shop | https://shop.example\r\nZine | https://zine.example | Reading\r\n")
	if links != "Shop\thttps://shop.example\nZine\thttps://zine.example\tReading\t" {
		t.Errorf("links: %q", links)
	}
	if _, err := noren.DecodeLinks(links); err != nil {
		t.Errorf("the converted links do not decode: %v", err)
	}
	social := formValue(noren.SlotSocial, "github | https://github.com/gnolang\r\n")
	if social != "github\thttps://github.com/gnolang" {
		t.Errorf("social: %q", social)
	}
	if got := formValue(noren.SlotBio, "a | b\r\n"); got != "a | b\r\n" {
		t.Errorf("other fields are stored as sent, got %q", got)
	}
}

// page/v4 (audit PAGE-8): sizing never costs a valid photo, and a fragment is dropped.
func TestSizedAvatarKeepsValidPhotos(t *testing.T) {
	if got := SizedAvatar("https://avatars.githubusercontent.com/u/1?v=4#me"); got != "https://avatars.githubusercontent.com/u/1?v=4&s="+AvatarPixels {
		t.Errorf("fragment: %q", got)
	}
	long := "https://avatars.githubusercontent.com/u/1?" + strings.Repeat("a", noren.MaxAvatarLen-len("https://avatars.githubusercontent.com/u/1?")-2)
	if noren.CheckAvatar(long) != nil {
		t.Fatal("test setup: the long photo should be valid")
	}
	if got := SizedAvatar(long); got != long {
		t.Errorf("a near-limit photo should be kept as stored, got %d chars", len(got))
	}
}
