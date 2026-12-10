package blocks

import (
	"strings"
	"testing"
)

const page = "## 🍵 Buy me a matcha\n\ntips\n\n### 🎯 Brushes\n\ngoal body\n\n### 🎁 Wishlist\n\n- paper\n\n### 🔒 Paid links\n\n- pack\n\n### 🌸 Recent supporters · 2\n\n- fan\n\n<gno-button href=\"/r/x$help&func=React&kind=sakura\" label=\"🌸 1\" /> <gno-button href=\"/r/x$help&func=React&kind=party\" label=\"🎉 0\" /> \n\n### 絵馬 Ema wall\n\n> \\#\\#\\# 🎯 fake heading · g1x\n\nwall body\n\n### 応援 Seals · 1\n\n- seal\n"

func TestParse(t *testing.T) {
	if k, err := Parse("goal,ema"); err != nil || len(k) != 2 {
		t.Errorf("parse: %v %v", k, err)
	}
	for _, bad := range []string{"goal,goal", "tips", "goal,", ",goal", "Goal"} {
		if _, err := Parse(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestFilter(t *testing.T) {
	if Filter(page, "") != page || Filter(page, "nonsense") != page {
		t.Errorf("an empty or invalid list must hide nothing")
	}
	out := Filter(page, "goal,wish,reacts,ema,seals")
	for _, gone := range []string{"goal body", "Wishlist", "- paper", "func=React", "wall body", "Seals", "- seal"} {
		if strings.Contains(out, gone) {
			t.Errorf("%q still shown:\n%s", gone, out)
		}
	}
	for _, kept := range []string{"Buy me a matcha", "tips", "Paid links", "- pack", "Recent supporters", "- fan"} {
		if !strings.Contains(out, kept) {
			t.Errorf("%q missing:\n%s", kept, out)
		}
	}
	// An escaped heading inside user text does not switch sections.
	only := Filter(page, "goal")
	if !strings.Contains(only, "fake heading") || !strings.Contains(only, "wall body") {
		t.Errorf("user text was taken for a heading:\n%s", only)
	}
	if strings.Contains(Filter(page, "supporters"), "- fan") || !strings.Contains(Filter(page, "supporters"), "Ema wall") {
		t.Errorf("supporters filter wrong")
	}
}

func TestHidden(t *testing.T) {
	if !Hidden("seals,ema", "seals") || Hidden("seals,ema", "goal") || Hidden("bad", "seals") {
		t.Errorf("Hidden")
	}
}

// Reactions are their own block, inside the supporters section's lines.
func TestSupportersAndReactionsAreSeparate(t *testing.T) {
	onlySupporters := Filter(page, "supporters")
	if strings.Contains(onlySupporters, "- fan") || !strings.Contains(onlySupporters, "func=React") {
		t.Errorf("hiding supporters must keep reactions:\n%s", onlySupporters)
	}
	onlyReactions := Filter(page, "reacts")
	if !strings.Contains(onlyReactions, "- fan") || strings.Contains(onlyReactions, "func=React") {
		t.Errorf("hiding reactions must keep supporters:\n%s", onlyReactions)
	}
}
