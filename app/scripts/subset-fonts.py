"""Builds the web font subsets the site serves (app/src/app/fonts).

The Japanese faces hold about 17,000 glyphs. Served whole, or as Google's
~120 unicode-range slices per weight, they cost hundreds of @font-face rules
on every page. The site needs far fewer: Latin, kana, CJK punctuation and the
kanji its own text uses. A name a user types with other kanji falls back to
the system's Japanese font.

Run from app/:  python scripts/subset-fonts.py
It reads every character in src/ (so new interface text is covered when the
script is run again), writes the subsets as WOFF2 and charset.txt, which
src/app/fonts/charset.test.ts checks against the source.

Sources: app/src/server/fonts (SIL OFL 1.1, see OFL.txt there).
"""

from pathlib import Path

from fontTools import subset

APP = Path(__file__).resolve().parent.parent
SRC = APP / "src"
FULL = SRC / "server" / "fonts"
OUT = SRC / "app" / "fonts"

FACES = {
    "MPLUSRounded1c-ExtraBold.ttf": "mplus-rounded-800.woff2",
    "ZenMaruGothic-Medium.ttf": "zen-maru-500.woff2",
    "ZenMaruGothic-Bold.ttf": "zen-maru-700.woff2",
}

# Whole blocks the site always carries.
RANGES = [
    (0x0020, 0x007E),  # ASCII
    (0x00A0, 0x00FF),  # Latin-1 punctuation and letters
    (0x2010, 0x2027),  # dashes, quotes, bullets, ellipsis
    (0x2190, 0x21FF),  # arrows
    (0x3000, 0x303F),  # CJK punctuation
    (0x3040, 0x309F),  # hiragana
    (0x30A0, 0x30FF),  # katakana
    (0xFF01, 0xFF5E),  # full-width forms
]


def is_cjk(ch: str) -> bool:
    cp = ord(ch)
    return 0x3400 <= cp <= 0x9FFF or 0xF900 <= cp <= 0xFAFF


def source_chars() -> set[str]:
    chars: set[str] = set()
    for path in SRC.rglob("*"):
        if path.suffix in {".ts", ".tsx", ".css"} and "__fixtures__" not in path.parts:
            chars.update(path.read_text(encoding="utf-8"))
    return chars


def main() -> None:
    wanted = {chr(cp) for lo, hi in RANGES for cp in range(lo, hi + 1)}
    wanted |= {ch for ch in source_chars() if is_cjk(ch)}
    OUT.mkdir(parents=True, exist_ok=True)
    text = "".join(sorted(wanted))
    for src_name, out_name in FACES.items():
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        font = subset.load_font(str(FULL / src_name), opts)
        sub = subset.Subsetter(opts)
        sub.populate(text=text)
        sub.subset(font)
        subset.save_font(font, str(OUT / out_name), opts)
        print(f"{out_name}: {(OUT / out_name).stat().st_size // 1024} KB")
    kanji = "".join(sorted(ch for ch in wanted if is_cjk(ch)))
    (OUT / "charset.txt").write_text(kanji + "\n", encoding="utf-8")
    print(f"{len(kanji)} kanji from the source, plus kana and Latin")


if __name__ == "__main__":
    main()
