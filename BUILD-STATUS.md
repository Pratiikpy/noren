# Build status

The single progress list for [GOAL.md](GOAL.md). States: PASS, FAIL, PENDING, BLOCKED. A row moves to PASS only with evidence a reader can check.

## Phase 0: unknowns

| Item | State | Evidence |
|---|---|---|
| Spikes R1 to R8 | Done, see VALIDATION.md | [docs/VALIDATION.md](docs/VALIDATION.md) |
| T-1 to T-21 | **Done, 2026-12-09.** All PASS; T-15 (flood bounds) and T-19 (admin switch) leave named checks for the hub's release gate | [docs/TEST-PLAN.md](docs/TEST-PLAN.md) §2, with tx hashes for every on-chain step |
| PRD v0.2 matches the prototype | PASS | docs/PRD.md: F1 nym names, F13 secrecy note, F20–F23 added, v0 release list updated |
| ARCHITECTURE, USER-JOURNEYS, SECURITY docs | PASS (v0.2, updated with the Phase 0 results) | docs/ARCHITECTURE.md, docs/USER-JOURNEYS.md, docs/SECURITY.md |
| v0 feature set locked | PASS | the owner, 2026-12-09 (HUMAN.md) |

## Phase 1: foundations

| # | Item | Done checks | State | Evidence |
|---|---|---|---|---|
| 1.1 | Repository and tooling | git repo; layout per ADR-2; `scripts/check.py` runs fmt, lint, tests and every audit-harness rule on every package; dependency vendoring (ADR-12); CI on Linux at onyx's release | PASS | `python scripts/check.py`: "audit harness: 10 records, all clean / all checks passed"; `.github/workflows/check.yml` (not run until the repository is pushed, H-3) |
| 1.2 | Package `p/nym-noren001/noren/v0` | Types, limits, validation (text, URL, avatar, slots), five curtains with SVG banners, five tip units, page and card rendering with every user string escaped; tests for hostile input; harness clean; deployed on onyx and read back | PENDING (deploy held until the hub is stable, since a `/p/` package can never change) | 9/9 tests PASS, harness 10/10 clean |
| 1.3 | Hub skeleton | — | PENDING | — |
| 1.4 | Home realm template | — | PENDING | — |
| 1.5 | Web app shell | — | PENDING | — |
| 1.6 | Deploy pipeline | — | BLOCKED on H-2 (server and domain) for the public URL; everything else proceeds | — |

## Phases 2 to 8

Not started. Each feature gets its row, with done checks written before it is built (GOAL.md, loop step 1).

## Design reference

| Item | State | Evidence |
|---|---|---|
| Clickable prototype (home, page, make, discover, studio) | Done, version 8 | `prototype/index.html`, published as a private artifact. Checked at 1920, 1440, 1024 and 390 px; no page errors; no horizontal overflow; tip, unlock, name check, cancel and publish flows driven by Playwright |

## Carried into Phase 1 (from Phase 0)

- Build `Manifest()` slot hashing with the editor (T-4).
- Hub release-gate tests: size bounds, per-fan rate limits, flood run on onyx (T-15); the admin switch that stops new goals in an old version (T-19); refunded amounts leave the displayed total (T-19).
- Measure every fan action's storage on the real hub against the ADR-9 budget (T-13).
- The app checks the balance and the chain ID before every signature (T-17).

## Cuts, mocks and postponements

None in the product yet. The prototype simulates every chain call; that is expected and does not count toward any feature.
