// Package hostile is a Phase 0 spike for Noren (test T-15): it checks that
// fan-written text cannot plant buttons, forms, links or headings on a page.
package hostile

import "gno.land/p/nt/markdown/sanitize/v0"

// Wish renders one fan wish the way the ema wall will.
func Wish(from, text string) string {
	return "> " + sanitize.InlineText(text) + " — @" + sanitize.InlineText(from)
}

// Link renders an owner link; an unsafe URL becomes plain text.
func Link(label, url string) string {
	u := sanitize.URL(url)
	if u == "" {
		return sanitize.InlineText(label)
	}
	return "[" + sanitize.InlineText(label) + "](" + u + ")"
}

// Render is required for a realm page.
func Render(_ string) string { return Wish("fan", "hi") }
