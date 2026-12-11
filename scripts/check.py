#!/usr/bin/env python3
"""Run every Gno check for Noren: format, lint, tests and the audit harness.

Usage: python scripts/check.py [--skip-audit]

Needs the gno binary on PATH (or GNO_BIN) and a gnolang/gno checkout at
../gno (or GNO_CHECKOUT) for the vendored dependencies and the audit harness.
Exits non-zero on the first failing step, printing its output.
"""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GNO_DIR = ROOT / "gno"
CHECKOUT = Path(os.environ.get("GNO_CHECKOUT", ROOT.parent / "gno"))
GNO = os.environ.get("GNO_BIN") or shutil.which("gno") or "gno"
HARNESS = CHECKOUT / "misc" / "audit-pattern-harness"

# Every rule the official harness knows. Each of our packages must have zero hits.
RULES = [
    "callback_param",
    "current_guard",
    "exported_pointer_leak",
    "interface_realm_param",
    "origin_caller_auth",
    "payment_user_call",
    "pkg_mutable_pointer",
    "render_map_iteration",
    "render_markdown_escape",
    "unsafe_previous_realm",
]

# Hits reviewed by hand and judged false positives, as "rule package-dir": reason.
# Each entry must say why; see docs/DECISIONS.md.
ACCEPTED: dict = {
    "current_guard gno/p/page/v1": (
        1,
        "page_test.gno passes cur.Previous() to Set on purpose, to prove page/v1 refuses a realm "
        "that is not the live cur (ADR-26); the package itself has no hit.",
    ),
    "current_guard gno/p/page/v2": (
        1,
        "the same deliberate test as page/v1, kept in page/v2 (ADR-26, ADR-31); the package itself has no hit.",
    ),
    "current_guard gno/p/page/v3": (
        1,
        "the same deliberate test as page/v1, kept in page/v3 (ADR-26, ADR-33); the package itself has no hit.",
    ),
    "current_guard gno/p/page/v4": (
        1,
        "the same deliberate test as page/v1, kept in page/v4 (ADR-26, ADR-43); the package itself has no hit.",
    ),
    "origin_caller_auth gno/r/home": (
        1,
        "init refuses a deploy signed by anyone but the page owner. init has no cur realm and no realm can call it: "
        "it runs once, in the owner's own MsgAddPackage (or when onyx enables that parked package, with the creator as "
        "origin, keeper_inert.go). It grants nothing; no function after deploy reads OriginCaller (ADR-43).",
    ),
}


def packages() -> list:
    dirs = [m.parent for m in GNO_DIR.rglob("gnomod.toml") if "vendor" not in m.parts]
    return sorted(dirs)


def run(cmd: list, cwd: Path) -> None:
    res = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = (res.stdout + res.stderr).strip()
    if res.returncode != 0 or "runtime error" in out:
        print(f"FAIL: {' '.join(cmd)} in {cwd.relative_to(ROOT)}\n{out}")
        sys.exit(1)


def check_format(pkg: Path) -> None:
    res = subprocess.run(
        [GNO, "fmt", "-diff", "."], cwd=pkg, capture_output=True, text=True, encoding="utf-8", errors="replace"
    )
    if res.returncode != 0:
        print(f"FAIL: gno fmt would change files in {pkg.relative_to(ROOT)}:\n{res.stdout}{res.stderr}")
        sys.exit(1)


def audit(pkgs: list) -> None:
    if not HARNESS.is_dir():
        print(f"FAIL: audit harness not found at {HARNESS}")
        sys.exit(1)
    with tempfile.TemporaryDirectory() as tmp:
        records = []
        for pkg in pkgs:
            rel = pkg.relative_to(GNO_DIR).as_posix().replace("/", "-")
            for rule in RULES:
                hits = ACCEPTED.get(f"{rule} {pkg.relative_to(ROOT).as_posix()}", (0,))[0]
                rec = Path(tmp) / f"{rel}-{rule}.yaml"
                rec.write_text(
                    f"id: noren-{rel}-{rule}\n"
                    f"title: Noren {pkg.relative_to(ROOT).as_posix()} under {rule}\n"
                    f"rule: {rule}\n"
                    "fixtures:\n"
                    f"  - name: {rel}\n"
                    f"    path: {pkg.as_posix()}\n"
                    "    want_gno_test: pass\n"
                    f"    want_pattern_hits: {hits}\n",
                    encoding="utf-8",
                )
                records.append(str(rec))
        # The harness timeout covers the whole run, and it runs each package's
        # tests once per rule; allow two minutes per record (hub tests take ~1 min).
        timeout = f"{max(20, 2 * len(records))}m"
        cmd = ["go", "run", "./cmd/auditpattern", "-gno-bin", GNO, "-timeout", timeout] + records
        res = subprocess.run(cmd, cwd=HARNESS, capture_output=True, text=True, encoding="utf-8", errors="replace")
        report = res.stdout + res.stderr
        failed = [line for line in report.splitlines() if "status: FAIL" in line or "FAIL" == line.strip()]
        if res.returncode != 0 or failed:
            print("FAIL: audit harness\n" + report)
            sys.exit(1)
        print(f"audit harness: {len(records)} records, all clean")


def main() -> None:
    skip_audit = "--skip-audit" in sys.argv
    subprocess.run([sys.executable, str(ROOT / "scripts" / "sync-deps.py"), str(CHECKOUT)], check=True, capture_output=True)
    pkgs = packages()
    for pkg in pkgs:
        check_format(pkg)
        run([GNO, "lint", "."], pkg)
        run([GNO, "test", "."], pkg)
        print(f"ok  {pkg.relative_to(ROOT).as_posix()}")
    if not skip_audit:
        audit(pkgs)
    print("all checks passed")


if __name__ == "__main__":
    main()
