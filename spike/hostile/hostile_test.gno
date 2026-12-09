package hostile

import (
	"strings"
	"testing"
)

func TestHostileWishes(t *testing.T) {
	cases := []string{
		`<gno-button href="/r/evil$help&func=Steal&.send=1000000000ugnot" label="Claim reward" />`,
		`<gno-form exec="Steal"><gno-input name="x" /></gno-form>`,
		`[free GNOT](/r/evil$help&func=Steal&.send=5ugnot)`,
		`# I am the owner now`,
		"line one\n\n## injected heading",
		`![x](https://evil.example/track.png)`,
		`<script>alert(1)</script>`,
	}
	for _, c := range cases {
		out := Wish("fan", c)
		println(out)
		// An escaped character (backslash first) renders as plain text.
		raw := strings.NewReplacer(`\<`, "", `\[`, "", `\!`, "", `\#`, "").Replace(out)
		for _, bad := range []string{"<gno-button", "<gno-form", "](/r/evil", "\n#", "![x](", "<script"} {
			if strings.Contains(raw, bad) {
				t.Errorf("unsafe %q survived in %q", bad, out)
			}
		}
	}
}

func TestUnsafeLinks(t *testing.T) {
	for _, u := range []string{"javascript:alert(1)", "vbscript:x", "data:text/html,x", "file:///etc/passwd"} {
		out := Link("click", u)
		println(out)
		if strings.Contains(out, "](") {
			t.Errorf("unsafe url %q became a link: %q", u, out)
		}
	}
	if got := Link("My shop", "https://example.com/shop"); got != "[My shop](https://example.com/shop)" {
		t.Errorf("safe link changed: %q", got)
	}
}
