#!/usr/bin/env python3
"""Vendor the /p/ packages Noren imports into gno/vendor.

The gno toolchain resolves imports from the workspace (gno/gnowork.toml) before
its download cache. On Windows the download path is broken (backslashes in
package paths), so we copy every imported package, and everything it imports,
from a local gnolang/gno checkout into the workspace instead.

Usage: python scripts/sync-deps.py [path/to/gnolang/gno]
The default checkout is ../gno next to this repository.
"""

import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GNO_DIR = ROOT / "gno"
VENDOR = GNO_DIR / "vendor"
OWN_PREFIX = "gno.land/p/nym-noren001/", "gno.land/r/nym-noren001/"
IMPORT_BLOCK_RE = re.compile(r'^import\s*\((.*?)^\)', re.M | re.S)
IMPORT_ONE_RE = re.compile(r'^import\s+(?:\w+\s+)?"([^"]+)"', re.M)
PATH_RE = re.compile(r'"(gno\.land/[pr]/[^"]+)"')


def file_imports(src: str) -> set:
    """Import paths declared by one Gno file (not strings elsewhere in it)."""
    found = set(PATH_RE.findall(" ".join(IMPORT_BLOCK_RE.findall(src))))
    found.update(p for p in IMPORT_ONE_RE.findall(src) if p.startswith("gno.land/"))
    return found


def module_index(examples: Path) -> dict:
    """Map each module path declared under examples/ to its directory."""
    index = {}
    for mod in examples.rglob("gnomod.toml"):
        m = re.search(r'^module\s*=\s*"([^"]+)"', mod.read_text(encoding="utf-8"), re.M)
        if m:
            index[m.group(1)] = mod.parent
    return index


def imports_of(pkg_dir: Path, with_tests: bool) -> set:
    found = set()
    for f in pkg_dir.glob("*.gno"):
        if not with_tests and (f.name.endswith("_test.gno") or f.name.endswith("_filetest.gno")):
            continue
        found.update(file_imports(f.read_text(encoding="utf-8")))
    return found


def own_packages() -> list:
    return [m.parent for m in GNO_DIR.rglob("gnomod.toml") if VENDOR not in m.parents]


def main() -> int:
    checkout = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "gno"
    examples = checkout / "examples"
    if not examples.is_dir():
        print(f"no examples/ in {checkout}; pass the gnolang/gno checkout path", file=sys.stderr)
        return 1
    index = module_index(examples)

    wanted = set()
    for pkg in own_packages():
        wanted.update(i for i in imports_of(pkg, with_tests=True) if not i.startswith(OWN_PREFIX))

    resolved, queue = {}, sorted(wanted)
    while queue:
        path = queue.pop()
        if path in resolved:
            continue
        if path not in index:
            print(f"cannot resolve {path} in {examples}", file=sys.stderr)
            return 1
        resolved[path] = index[path]
        # Dependencies of dependencies are needed for their non-test files only.
        queue.extend(sorted(imports_of(index[path], with_tests=False) - resolved.keys()))

    if VENDOR.exists():
        shutil.rmtree(VENDOR)
    for path, src in sorted(resolved.items()):
        dst = VENDOR / path.removeprefix("gno.land/")
        # Only the package's own files: sub-directories are separate packages.
        dst.mkdir(parents=True, exist_ok=True)
        for f in src.iterdir():
            if f.is_file() and (f.name == "gnomod.toml" or f.suffix == ".gno") and not f.name.endswith(("_test.gno", "_filetest.gno")):
                shutil.copy2(f, dst / f.name)
    print(f"vendored {len(resolved)} packages into {VENDOR.relative_to(ROOT)}:")
    for path in sorted(resolved):
        print(f"  {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
