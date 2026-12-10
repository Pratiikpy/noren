package noren

import (
	"strings"
	"testing"
)

func TestLinkGroupsAndArchiveRoundTrip(t *testing.T) {
	in := []Link{
		{Label: "Shop", URL: "https://example.com/shop"},
		{Label: "Zine", URL: "https://example.com/zine", Group: "Read"},
		{Label: "Old drop", URL: "https://example.com/old", Archived: true},
		{Label: "Blog", URL: "https://example.com/blog", Group: "Read", Archived: true},
	}
	enc := EncodeLinks(in)
	if !strings.HasPrefix(enc, "Shop\thttps://example.com/shop\n") {
		t.Errorf("a plain link should keep the v0 form:\n%q", enc)
	}
	out, err := DecodeLinks(enc)
	if err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(out) != len(in) {
		t.Fatalf("got %d links", len(out))
	}
	for i := range in {
		if out[i] != in[i] {
			t.Errorf("link %d: got %+v, want %+v", i, out[i], in[i])
		}
	}
}

func TestDecodeLinksReadsV0AndRefusesJunk(t *testing.T) {
	if l, err := DecodeLinks("Shop\thttps://example.com"); err != nil || len(l) != 1 || l[0].Group != "" || l[0].Archived {
		t.Errorf("v0 form: %+v %v", l, err)
	}
	for _, bad := range []string{
		"Shop\thttps://example.com\tRead",                                         // three fields
		"Shop\thttps://example.com\tRead\thidden",                                 // unknown flag
		"Shop\thttps://example.com\t" + strings.Repeat("g", MaxGroupLen+1) + "\t", // group too long
		"Shop\tjavascript:alert(1)\tRead\t",
	} {
		if _, err := DecodeLinks(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestGroupLinks(t *testing.T) {
	g := GroupLinks([]Link{
		{Label: "A", URL: "https://a.example", Group: "Music"},
		{Label: "B", URL: "https://b.example"},
		{Label: "C", URL: "https://c.example", Group: "Art"},
		{Label: "D", URL: "https://d.example", Group: "Music"},
		{Label: "E", URL: "https://e.example", Archived: true},
	})
	names := []string{}
	for _, x := range g {
		names = append(names, x.Name+":"+itoa(len(x.Links)))
	}
	if got := strings.Join(names, ","); got != ":1,Music:2,Art:1" {
		t.Errorf("groups = %s", got)
	}
}

func itoa(n int) string {
	return string(rune('0' + n))
}

func TestCheckSocial(t *testing.T) {
	ok := []Social{
		{Kind: "github", URL: "https://github.com/hana"},
		{Kind: "x", URL: "https://twitter.com/hana"},
		{Kind: "youtube", URL: "https://www.youtube.com/@hana"},
		{Kind: "mastodon", URL: "https://mastodon.social/@hana"},
		{Kind: "website", URL: "https://hana.example"},
		{Kind: "farcaster", URL: "https://farcaster.xyz/hana"},
	}
	for _, s := range ok {
		if err := CheckSocial(s); err != nil {
			t.Errorf("%+v refused: %v", s, err)
		}
	}
	bad := map[string]Social{
		"other host":   {Kind: "github", URL: "https://evil.example/github.com"},
		"lookalike":    {Kind: "github", URL: "https://notgithub.com/hana"},
		"userinfo":     {Kind: "github", URL: "https://github.com@evil.example/"},
		"unknown kind": {Kind: "myspace", URL: "https://myspace.com/hana"},
		"bad scheme":   {Kind: "website", URL: "javascript:alert(1)"},
	}
	for name, s := range bad {
		if CheckSocial(s) == nil {
			t.Errorf("%s accepted: %+v", name, s)
		}
	}
	dup := EncodeSocials([]Social{ok[0], ok[0]})
	if _, err := DecodeSocials(dup); err != ErrDuplicate {
		t.Errorf("duplicate: %v", err)
	}
	many := make([]Social, MaxSocials+1)
	for i := range many {
		many[i] = Social{Kind: "website", URL: "https://example.com/" + itoa(i)}
	}
	if _, err := DecodeSocials(EncodeSocials(many)); err != ErrTooMany {
		t.Errorf("too many: %v", err)
	}
}

func TestRenderSocials(t *testing.T) {
	out := RenderSocials([]Social{
		{Kind: "github", URL: "https://github.com/hana_(art)"},
		{Kind: "github", URL: "https://evil.example"},
	})
	if !strings.Contains(out, "[![GitHub](data:image/svg+xml;base64,") {
		t.Errorf("no GitHub logo:\n%s", out)
	}
	if !strings.Contains(out, "](https://github.com/hana_%28art%29)") {
		t.Errorf("parentheses should be encoded:\n%s", out)
	}
	if strings.Contains(out, "evil.example") {
		t.Errorf("an invalid social link was drawn")
	}
}

func TestLayouts(t *testing.T) {
	if len(Layouts()) != 5 {
		t.Fatalf("want 5 layouts")
	}
	links := []Link{
		{Label: "Shop", URL: "https://example.com/shop"},
		{Label: "Zine", URL: "https://example.com/zine", Group: "Read"},
		{Label: "Secret old", URL: "https://example.com/old", Archived: true},
	}
	base := Profile{Name: "Hana", Theme: "matcha", Links: links}
	want := map[string][]string{
		"":        {"curtain", `label="Shop"`, "### Read"},
		"stack":   {"curtain", `label="Shop"`, "### Read"},
		"cards":   {"<gno-frame>", "**Shop**", `label="Open"`},
		"grid":    {`label="Zine"`, "### Read"},
		"split":   {"curtain", "<gno-columns>", "<gno-columns-sep />", "# Hana", `label="Zine"`},
		"minimal": {"- [Shop](https://example.com/shop)", "### Read"},
	}
	for layout, parts := range want {
		p := base
		p.Layout = layout
		out := RenderPage(p, "gno.land/r/nym-hana001/home", "")
		for _, w := range parts {
			if !strings.Contains(out, w) {
				t.Errorf("layout %q missing %q:\n%s", layout, w, out)
			}
		}
		if strings.Contains(out, "Secret old") {
			t.Errorf("layout %q shows an archived link", layout)
		}
		if strings.Count(out, "<gno-columns>") != strings.Count(out, "</gno-columns>") {
			t.Errorf("layout %q leaves a grid open", layout)
		}
		if strings.Count(out, "<gno-frame>") != strings.Count(out, "</gno-frame>") {
			t.Errorf("layout %q leaves a frame open", layout)
		}
	}
	minimal := base
	minimal.Layout = "minimal"
	if strings.Contains(RenderPage(minimal, "gno.land/r/x/home", ""), "curtain") {
		t.Errorf("minimal should not hang a curtain")
	}
}

func TestEveryLayoutIsSafe(t *testing.T) {
	for _, l := range Layouts() {
		p := Profile{
			Name:   `Eve <gno-button href="/r/evil$help&func=Steal" label="Claim" />`,
			Layout: l.Key,
			Links: []Link{
				{Label: `x](/r/evil$help&func=Steal) [y`, URL: "https://example.com/a)(b", Group: "## <gno-form exec=\"Steal\">"},
				{Label: "Bad", URL: "javascript:alert(1)"},
			},
		}
		out := RenderPage(p, "gno.land/r/nym-eve123/home", "")
		// A button's label is an escaped attribute, drawn as plain text, so
		// only markdown outside buttons can carry an injected link.
		var md []string
		for _, line := range strings.Split(out, "\n") {
			if !strings.HasPrefix(line, "<gno-button ") {
				md = append(md, line)
			}
		}
		raw := strings.NewReplacer(`\<`, "", `\[`, "", `\#`, "", `\]`, "").Replace(strings.Join(md, "\n"))
		if strings.Contains(out, `label="x](/r/evil$help&func`) {
			t.Errorf("layout %s: a button label was not attribute-escaped", l.Key)
		}
		for _, bad := range []string{`<gno-button href="/r/evil`, "](/r/evil", "<gno-form", "javascript:", "](https://example.com/a)"} {
			if strings.Contains(raw, bad) {
				t.Errorf("layout %s: unsafe %q:\n%s", l.Key, bad, out)
			}
		}
	}
}

func TestCheckSlotNewFields(t *testing.T) {
	if CheckSlot(SlotLayout, "cards") != nil || CheckSlot(SlotLayout, "") != nil || CheckSlot(SlotLayout, "tiles") == nil {
		t.Errorf("layout slot")
	}
	if CheckSlot(SlotSocial, "github\thttps://github.com/hana") != nil || CheckSlot(SlotSocial, "github\thttps://evil.example") == nil {
		t.Errorf("social slot")
	}
	if len(SlotKeys()) != 7 {
		t.Errorf("slot keys: %v", SlotKeys())
	}
}

func TestCardShowsPhotoAndSocials(t *testing.T) {
	c := Card(Profile{Name: "Hana", Social: []Social{{Kind: "github", URL: "https://github.com/hana"}}}, "/u/nym-hana001")
	for _, w := range []string{"![Hana](" + KobanDataURI() + ")", "[![GitHub]", "[Visit the page](/u/nym-hana001)"} {
		if !strings.Contains(c, w) {
			t.Errorf("card missing %q:\n%s", w, c)
		}
	}
}
