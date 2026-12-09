package hub

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
)

// fakeAddr builds a 40-character id whose path starts with path.
func fakeAddr(path string, n int) string {
	s := "g1" + path + strconv.Itoa(n)
	for len(s) < 40 {
		s += "x"
	}
	return s
}

func TestBucketsSpillAndStayBounded(t *testing.T) {
	prefix := "t/spill/"
	// 300 records that all start with the same character: an attacker filling
	// one victim's bucket.
	for i := 0; i < 300; i++ {
		setRecord(prefix, fakeAddr("aa", i), []string{strconv.Itoa(i)})
	}
	for i := 0; i < 300; i++ {
		f, ok := getRecord(prefix, fakeAddr("aa", i))
		uassert.True(t, ok, "record lost: "+strconv.Itoa(i))
		uassert.Equal(t, strconv.Itoa(i), f[0])
	}
	// Every bucket is capped.
	buckets.Iterate(prefix, prefix+"~", func(k string, v any) bool {
		uassert.True(t, lineCount(v.(string)) <= BucketCap, "bucket over cap: "+k)
		return false
	})
	// Deleting from a shallow bucket keeps deeper records reachable.
	deleteRecord(prefix, fakeAddr("aa", 0))
	_, ok := getRecord(prefix, fakeAddr("aa", 0))
	uassert.False(t, ok)
	_, ok = getRecord(prefix, fakeAddr("aa", 299))
	uassert.True(t, ok, "a deeper record became unreachable")
	// An update keeps the record where it is.
	setRecord(prefix, fakeAddr("aa", 299), []string{"updated"})
	f, _ := getRecord(prefix, fakeAddr("aa", 299))
	uassert.Equal(t, "updated", f[0])
}

func TestLineHelpers(t *testing.T) {
	b := putLine("", "g1a", []string{"1"})
	b = putLine(b, "g1ab", []string{"2"})
	b = putLine(b, "g1a", []string{"3"})
	f, ok := findLine(b, "g1a")
	uassert.True(t, ok)
	uassert.Equal(t, "3", f[0])
	f, _ = findLine(b, "g1ab")
	uassert.Equal(t, "2", f[0]) // an id that is a prefix of another does not collide
	uassert.Equal(t, 2, lineCount(b))
	uassert.False(t, strings.Contains(dropLine(b, "g1a"), "g1a|"))
	uassert.True(t, strings.Contains(dropLine(b, "g1a"), "g1ab|"))
}
