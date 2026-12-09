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

func TestFirstRecordsShareTheTopBucket(t *testing.T) {
	prefix := "t/top/"
	// Fans whose addresses start differently still share level 0 until it
	// holds BucketCap lines, so a new page's first supporters add one line
	// each instead of one tree entry each.
	for i, path := range []string{"aa", "qq", "zz", "77"} {
		setRecord(prefix, fakeAddr(path, i), []string{"1"})
	}
	n := 0
	buckets.Iterate(prefix, prefix+"~", func(k string, v any) bool {
		n++
		uassert.Equal(t, prefix, k)
		uassert.Equal(t, 4, lineCount(v.(string)))
		return false
	})
	uassert.Equal(t, 1, n)
}

func TestRecentsPackAndCap(t *testing.T) {
	p := &page{}
	uassert.Equal(t, 0, len(recentsOf(p)))
	for i := 1; i <= RecentSize+3; i++ {
		pushRecent(p, recent{fan: address(fakeAddr("rr", i)), ugnot: int64(i), at: int64(100 + i), kind: "tip", msg: "a|b " + strconv.Itoa(i)})
	}
	rs := recentsOf(p)
	uassert.Equal(t, RecentSize, len(rs))
	// Newest first, every field intact, "|" inside a message kept.
	uassert.Equal(t, int64(RecentSize+3), rs[0].ugnot)
	uassert.Equal(t, int64(100+RecentSize+3), rs[0].at)
	uassert.Equal(t, "tip", rs[0].kind)
	uassert.Equal(t, "a|b "+strconv.Itoa(RecentSize+3), rs[0].msg)
	uassert.Equal(t, address(fakeAddr("rr", RecentSize+3)), rs[0].fan)
	uassert.Equal(t, int64(4), rs[RecentSize-1].ugnot)
	pushRecent(p, recent{fan: address(fakeAddr("rr", 99)), ugnot: 1, at: 1, kind: "pledge", msg: ""})
	uassert.Equal(t, "", recentsOf(p)[0].msg)
}

func TestEmaPacking(t *testing.T) {
	in := []emaEntry{
		{id: 1, fan: address(fakeAddr("ee", 1)), at: 10, text: "a|b"},
		{id: 2, fan: address(fakeAddr("ee", 2)), at: 11, hidden: true, text: "暖簾"},
	}
	out := decodeEma(encodeEma(in))
	uassert.Equal(t, 2, len(out))
	uassert.Equal(t, "a|b", out[0].text)
	uassert.True(t, out[1].hidden)
	uassert.Equal(t, int64(11), out[1].at)
	uassert.Equal(t, 2, out[1].id)
	uassert.Equal(t, 0, len(decodeEma("")))
}
