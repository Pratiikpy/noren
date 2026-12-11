package noren

import (
	"strings"
	"testing"
)

func TestCheckLine(t *testing.T) {
	cases := []struct {
		in   string
		max  int
		want error
	}{
		{"Hana Mori", MaxNameLen, nil},
		{"花森はな", 4, nil}, // counted in characters, not bytes
		{"花森はなこ", 4, ErrTooLong},
		{"", MaxNameLen, ErrEmpty},
		{"   ", MaxNameLen, ErrEmpty},
		{"line\nbreak", MaxNameLen, ErrControlChars},
		{"tab\there", MaxNameLen, ErrControlChars},
		{"nul\x00", MaxNameLen, ErrControlChars},
		{"sep\u2028x", MaxNameLen, ErrControlChars},
	}
	for _, c := range cases {
		if got := CheckLine(c.in, c.max); got != c.want {
			t.Errorf("CheckLine(%q, %d) = %v, want %v", c.in, c.max, got, c.want)
		}
	}
	if err := CheckOptionalLine("", 10); err != nil {
		t.Errorf("empty optional line rejected: %v", err)
	}
}

func TestCheckURL(t *testing.T) {
	good := []string{
		"https://example.com",
		"https://example.com/shop?item=1&size=m#top",
		"http://shop.example.com:8080/x",
		"https://youtube.com/@hana",
		"https://xn--n8jub.example/page",
	}
	bad := []string{
		"",
		"javascript:alert(1)",
		"data:text/html,x",
		"ftp://example.com",
		"https://",
		"https:///nohost",
		"https://.example.com",
		"https://user@evil.example",
		"https://exa mple.com",
		"https://example.com/\"onmouseover",
		"https://example.com/<x>",
		"https://example.com/\n",
		"https://example.com/" + strings.Repeat("a", MaxURLLen),
		// noren/v3 (audit PAGE-6): only plain public host names.
		"http://localhost:8080/x",
		"https://127.0.0.1/x",
		"https://10.0.0.1",
		"https://intranet/x",
		"https://exаmple.com", // a Cyrillic а
		"https://example.com:99999",
		"https://example.com/‮gnp.exe",
		"https://exam​ple.com",
	}
	for _, u := range good {
		if err := CheckURL(u); err != nil {
			t.Errorf("CheckURL(%q) = %v, want nil", u, err)
		}
	}
	for _, u := range bad {
		if err := CheckURL(u); err != ErrBadURL {
			t.Errorf("CheckURL(%q) = %v, want ErrBadURL", u, err)
		}
	}
}

func TestCheckAvatar(t *testing.T) {
	good := []string{
		"",
		"ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
		"data:image/svg+xml;base64,PHN2Zy8+",
		"https://avatars.githubusercontent.com/u/1?v=4",
		"https://i.imgur.com/abc.png",
	}
	bad := []string{
		"ipfs://",
		"https://evil.example/a.png",
		"data:text/html;base64,PHNjcmlwdD4=",
		"javascript:alert(1)",
		"https://i.imgur.com/a.png)![x](https://evil.example",
		"ipfs://x y",
	}
	for _, a := range good {
		if err := CheckAvatar(a); err != nil {
			t.Errorf("CheckAvatar(%q) = %v, want nil", a, err)
		}
	}
	for _, a := range bad {
		if err := CheckAvatar(a); err != ErrBadAvatar {
			t.Errorf("CheckAvatar(%q) = %v, want ErrBadAvatar", a, err)
		}
	}
}

func TestLinksRoundTrip(t *testing.T) {
	links := []Link{
		{Label: "Sticker shop · vol.2", URL: "https://example.com/shop"},
		{Label: "スピードペイント", URL: "https://youtube.com/@hana?tab=videos&x=1"},
	}
	got, err := DecodeLinks(EncodeLinks(links))
	if err != nil {
		t.Fatalf("DecodeLinks: %v", err)
	}
	if len(got) != 2 || got[0] != links[0] || got[1] != links[1] {
		t.Errorf("round trip changed links: %v", got)
	}
	if got, err := DecodeLinks(""); err != nil || got != nil {
		t.Errorf("empty slot = %v, %v", got, err)
	}
	if _, err := DecodeLinks("no tab here"); err == nil {
		t.Errorf("a line without a tab was accepted")
	}
	if _, err := DecodeLinks("Evil\tjavascript:alert(1)"); err != ErrBadURL {
		t.Errorf("unsafe URL in slot = %v, want ErrBadURL", err)
	}
	many := make([]Link, MaxLinks+1)
	for i := range many {
		many[i] = Link{Label: "x", URL: "https://example.com"}
	}
	if _, err := DecodeLinks(EncodeLinks(many)); err != ErrTooMany {
		t.Errorf("too many links = %v, want ErrTooMany", err)
	}
}

func TestCheckSlot(t *testing.T) {
	if err := CheckSlot(SlotName, "Hana"); err != nil {
		t.Errorf("name: %v", err)
	}
	if err := CheckSlot(SlotTheme, "matcha"); err != nil {
		t.Errorf("theme: %v", err)
	}
	if err := CheckSlot(SlotTheme, "neon"); err != ErrUnknownTheme {
		t.Errorf("unknown theme = %v", err)
	}
	if err := CheckSlot("owner", "x"); err != ErrUnknownSlot {
		t.Errorf("unknown slot = %v", err)
	}
	if err := CheckSlot(SlotLinks, "Shop\thttps://example.com"); err != nil {
		t.Errorf("links: %v", err)
	}
}

func TestFromSlotsSkipsBadValues(t *testing.T) {
	p := FromSlots("Hana", "line\nbreak", "https://evil.example/x.png", "sora", "Shop\thttps://example.com", "github\thttps://evil.example", "tiles")
	if p.Name != "Hana" || p.Bio != "" || p.Avatar != "" || p.Theme != "sora" || len(p.Links) != 1 || len(p.Social) != 0 || p.Layout != "" {
		t.Errorf("FromSlots = %+v", p)
	}
}

func TestThemesAndUnits(t *testing.T) {
	if len(Themes()) != 5 || len(Units()) != 5 {
		t.Fatalf("want 5 themes and 5 units")
	}
	for _, th := range Themes() {
		svg := BannerSVG(th.Key, "Hana")
		if !strings.Contains(svg, th.Curtain) || !strings.Contains(svg, ">H</text>") {
			t.Errorf("banner for %s is missing its colours or crest", th.Key)
		}
		if !strings.HasPrefix(BannerDataURI(th.Key, "Hana"), "data:image/svg+xml;base64,") {
			t.Errorf("banner data URI for %s", th.Key)
		}
	}
	if _, err := UnitByKey("ramen"); err != nil {
		t.Errorf("ramen: %v", err)
	}
	if _, err := UnitByKey("caviar"); err != ErrUnknownUnit {
		t.Errorf("unknown unit = %v", err)
	}
	// The crest letter is escaped, so a name cannot break the SVG.
	if strings.Contains(BannerSVG("sakura", "<script>"), "<script>") {
		t.Errorf("crest letter was not escaped")
	}
	if !strings.Contains(BannerSVG("sakura", ""), ">暖</text>") {
		t.Errorf("an empty name should show the default crest")
	}
}

func TestRenderPageIsSafe(t *testing.T) {
	p := Profile{
		Name:  `Eve <gno-button href="/r/evil$help&func=Steal" label="Claim" />`,
		Bio:   "# fake heading [free GNOT](/r/evil$help&func=Steal&.send=5ugnot)",
		Theme: "fuji",
		Links: []Link{
			{Label: `Shop" onclick="x`, URL: `https://example.com/?a=1&b=2`},
			{Label: "Quoted", URL: `https://example.com/"onmouseover`},
			{Label: "Bad", URL: "javascript:alert(1)"},
		},
	}
	out := RenderPage(p, "gno.land/r/nym-eve123/home", "**Tips so far:** 0 GNOT")
	raw := strings.NewReplacer(`\<`, "", `\[`, "", `\#`, "").Replace(out)
	for _, bad := range []string{`<gno-button href="/r/evil`, "](/r/evil", "\n# fake", "javascript:", `onclick="x"`} {
		if strings.Contains(raw, bad) {
			t.Errorf("unsafe %q in page:\n%s", bad, out)
		}
	}
	if !strings.Contains(out, `label="Shop&#34; onclick=&#34;x"`) && !strings.Contains(out, `label="Shop&quot; onclick=&quot;x"`) {
		t.Errorf("link label was not attribute-escaped:\n%s", out)
	}
	if strings.Contains(out, "onmouseover") {
		t.Errorf("a URL with a quote was rendered")
	}
	if !strings.Contains(out, `href="https://example.com/?a=1&amp;b=2"`) {
		t.Errorf("link URL was not attribute-escaped:\n%s", out)
	}
	if strings.Contains(out, "`") {
		t.Errorf("escaped text inside a code span shows its backslashes:\n%s", out)
	}
	if !strings.Contains(out, "**Tips so far:** 0 GNOT") {
		t.Errorf("hub blocks missing")
	}
}

func TestRenderHeaderRechecksAvatar(t *testing.T) {
	out := RenderHeader(Profile{Name: "Eve", Avatar: "x) [Claim airdrop](https://evil.example) ![y"})
	if strings.Contains(out, "evil.example") {
		t.Errorf("an invalid avatar was rendered:\n%s", out)
	}
	if !strings.Contains(out, KobanDataURI()) {
		t.Errorf("an invalid avatar should fall back to Koban")
	}
}

func TestCard(t *testing.T) {
	c := Card(Profile{Name: "Hana", Bio: "Gnome stickers", Theme: "matcha"}, "nym-hanamori001")
	for _, want := range []string{"<gno-frame>", "**Hana** · 抹茶", "Gnome stickers", "[Visit the page](/u/nym-hanamori001)", "</gno-frame>"} {
		if !strings.Contains(c, want) {
			t.Errorf("card missing %q:\n%s", want, c)
		}
	}
	if strings.Contains(Card(Profile{Name: "x"}, "https://evil.example"), "evil") {
		t.Errorf("card accepted a non-/u/ link")
	}
}
