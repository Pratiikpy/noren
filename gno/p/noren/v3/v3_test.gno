package noren

import (
	"encoding/base64"
	"strings"
	"testing"
)

// noren/v3 (audit PAGE-5): text that hides itself or flips its direction is refused.
func TestLinesRefuseHiddenAndFlippingCharacters(t *testing.T) {
	for _, s := range []string{"Hana\u202e!", "a\u2066b", "zero\u200bwidth", "word\u2060joiner", "\ufeffbom", "\u200dHana", "\u0301Hana", "\ufe0fHana"} {
		if CheckLine(s, 40) == nil {
			t.Errorf("CheckLine(%q) accepted text that hides or flips", s)
		}
	}
	// Joiners inside text stay: emoji sequences and several scripts need them.
	for _, s := range []string{"👩\u200d🎨 Hana", "می\u200cخواهم", "Café", "暖簾 Noren"} {
		if err := CheckLine(s, 40); err != nil {
			t.Errorf("CheckLine(%q) = %v, want nil", s, err)
		}
	}
}

// noren/v3 (audit PAGE-7): a brand logo leads to that brand's profile.
func TestSocialLinksCannotBounceElsewhere(t *testing.T) {
	bad := []Social{
		{Kind: "youtube", URL: "https://www.youtube.com/redirect?q=https://evil.example"},
		{Kind: "instagram", URL: "https://l.instagram.com/?u=https%3A%2F%2Fevil.example"},
		{Kind: "x", URL: "https://x.com//evil.example"},
		{Kind: "mastodon", URL: "https://evil.example/login"},
		{Kind: "mastodon", URL: "https://mastodon.social/@hana/123"},
	}
	for _, s := range bad {
		if CheckSocial(s) == nil {
			t.Errorf("CheckSocial(%v) accepted a link that hands visitors on", s)
		}
	}
	good := []Social{
		{Kind: "youtube", URL: "https://youtube.com/@hana"},
		{Kind: "github", URL: "https://github.com/gnolang"},
		{Kind: "mastodon", URL: "https://mastodon.social/@hana"},
	}
	for _, s := range good {
		if err := CheckSocial(s); err != nil {
			t.Errorf("CheckSocial(%v) = %v, want nil", s, err)
		}
	}
}

// noren/v3 (audit PAGE-9): an SVG photo is an image that pulls in and runs nothing.
func TestSVGPhotosAreInspected(t *testing.T) {
	svg := func(s string) string {
		return "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(s))
	}
	if err := CheckAvatar(svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>`)); err != nil {
		t.Errorf("a plain SVG was refused: %v", err)
	}
	if err := CheckAvatar(KobanDataURI()); err != nil {
		t.Errorf("Koban was refused: %v", err)
	}
	for _, s := range []string{
		`<svg><script>alert(1)</script></svg>`,
		`<svg onload="x()"></svg>`,
		`<svg><image href="https://tracker.example/p.png"/></svg>`,
		`<svg><foreignObject><div/></foreignObject></svg>`,
		`<p>not an svg</p>`,
	} {
		if CheckAvatar(svg(s)) == nil {
			t.Errorf("CheckAvatar accepted %q", s)
		}
	}
	if CheckAvatar("data:image/svg+xml;base64,!!!") == nil {
		t.Error("CheckAvatar accepted data that is not base64")
	}
}

// noren/v3 (audit PAGE-2): the footer says what is true.
func TestFooterSaysNorenCannotRemoveThePage(t *testing.T) {
	out := RenderPage(Profile{Name: "Hana", Theme: "sakura"}, "gno.land/r/nym-hana001/home", "")
	if !strings.Contains(out, "Noren cannot change or remove it") || strings.Contains(out, "no one can take it down") {
		t.Errorf("footer: %q", out[strings.LastIndex(out, "---"):])
	}
}
