package noren

import (
	"strings"
	"testing"
)

func TestTextEscapesDollars(t *testing.T) {
	out := Text("$GNOT/$ATOM and \\(x\\) and $$E$$")
	if strings.Contains(strings.ReplaceAll(out, "\\$", ""), "$") {
		t.Errorf("an unescaped $ is left: %q", out)
	}
	if strings.Contains(out, "\\(x") && !strings.Contains(out, "\\\\(x") {
		t.Errorf("a math opener \\( survives: %q", out)
	}
}

func TestCardTakesOnlyAHandle(t *testing.T) {
	ok := Card(Profile{Name: "Hana"}, "nym-hana001")
	if !strings.Contains(ok, "[Visit the page](/u/nym-hana001)") {
		t.Errorf("no link for a valid handle:\n%s", ok)
	}
	for _, bad := range []string{"../r/x$help&func=Steal", "/u/x", "Nym-X", "x y", "x)(y", "", strings.Repeat("a", 65)} {
		if strings.Contains(Card(Profile{Name: "Hana"}, bad), "Visit the page") {
			t.Errorf("linked a bad handle %q", bad)
		}
	}
}
