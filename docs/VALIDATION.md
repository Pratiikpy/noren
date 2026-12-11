# Noren: validation log

What was tested, how, and the result. PASS needs evidence. Updated 2026-12-08.

## Risk checks from the PRD (§9)

| # | Question | Result | Evidence |
|---|---|---|---|
| R1 + R4 live | Real Adena from the Chrome Web Store, driven from a web page | **PASS (live, end to end)** | Adena **1.23.1** downloaded from the Chrome Web Store (CRX, extension `oefglhbffgfkcpboeackfgdagmlnihnh`), loaded in a separate test Chromium. Throwaway testnet wallet `g15xvy5ahp06k54q3acne7z4vlsee9h6ec2yf8ey` imported, funded by the onyx agent faucet (tx `b034714b…6046`). The test page `noren/spike/adena-test.html` called `AddEstablish` (approved), `SwitchNetwork('onyx-1')` (approved), `DoContract` with `/vm.m_addpkg` (approval screen showed "AddPackage", fee 0.003232 GNOT) giving tx `7e700d4ac3a5fd5a0558b72af86a663e62279f2085f12a8e731a82d1b44e8e04`, indexer `success:true` at height 1715692, then enabled; `gno_render` returns "Deployed from a web page through Adena."; `onyx.testnets.gno.land/u/g15xvy…f8ey` shows it. `DoContract` with `/auth.m_create_session` (approval showed the session key `g1t9vh…928m3n`, allow-path, expiry) gave tx `2e785d3a379c69f348aa03697f20c009a98157cf78f0f18ce3d7e4ed35aefcc1`, `success:true`, height 1715704. Chain `auth/accounts/<addr>/sessions` lists a `SessionAccount` with master `g15xvy…`, `allow_paths` `vm/exec:gno.land/r/g15xvy…/home`, `expires_at` 1796833453. UX notes: Adena opens on **mainnet** by default (a dApp must request the switch); after a browser restart the popup asks for the password first; the approval popup does not open in a headless browser. |
| R1 | Can Adena sign `MsgAddPackage` from a web page? | **PASS (source, then live: see the row above)** | [onbloc/adena-wallet](https://github.com/onbloc/adena-wallet) (commit `56b288b`, 2026-12-08, extension v1.23.1), `validation-transaction.ts` `validateInjectionTransactionType` allows `'/vm.m_addpkg'` from injected (dApp) requests. Still to do: a live test with the store-published extension. |
| R2 | Cost of deploying a small home realm | **PASS: 0.2071 GNOT total** | onyx, tx `149695d92a8f58a811a3dc97c1422619dada9bba02c133852678aa61ecbc9092`, height 1715402. Balance 50,000,000 → 49,792,900 ugnot: 20,000 gas fee + about 187,100 storage deposit. `storage_price` = 100 ugnot/byte on both chains (`params/vm:p:storage_price`). `gas_used` 3,834,893. The package was about 1.9 KB including a test file. |
| R3 | Are mainnet GNOT transfers locked? | **PASS: not restricted** | `params/bank:p:restricted_denoms` = `[]` on mainnet and onyx (queried 2026-12-08). Caveat: 96% of genesis balances vest over 24 months (blog), so many holders have little *liquid* GNOT. |
| R4 | Does Adena support session keys? | **PASS (source)**; released build NOT VERIFIED | Same file allows `MSG_CREATE_SESSION_ENDPOINT` and the revoke messages; the comment says they are initiated from the wallet's own Add Session Account screen. Still to do: test a dApp-initiated session create. |
| R5 | Do calls to user-owned home realms count toward retention metrics? | **DECIDED from the rules** | The hackathon rules ([DoraHacks](https://dorahacks.io/hackathon/gnome-tavern/detail)): "500 / 1,500 transactions **directly** calling the project's realms (cross-realm calls from another realm do not count)"; "Team-funded wallets do not count". Design rule: (1) every fan action (tip, pledge, ema, reaction, supporter stamp) is a **direct user tx to the Noren hub realm** in our namespace, which unambiguously counts; (2) a home realm never forwards a user's action to the hub (that would be a cross-realm call and would not count); (3) owner edits to their own `r/<you>/home` are assumed **not** to count; (4) users' homes importing `p/noren` is our own product, not "another project", so adoption still needs a third-party project to import the card package. |
| R6 | Does gnoweb render `r/<address>/home` for users without a name? | **PASS (live)** | `https://onyx.testnets.gno.land/u/g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d` shows "Unregistered address … Contributions 1 … 暖簾 Noren spike …" rendered from our realm. Code: `gno.land/pkg/gnoweb/handler_http.go` fetches `/r/<ns>/home` for the name, then the address. |
| R7 | Reuse moul's reactions package | **PARTIAL** | `gno.land/p/moul/reactions/v0` exists on mainnet (Board/Page/Block API, closed 6-emoji palette, bounded page keys). **Not deployed on onyx** (`vm/qpaths` empty), so the testnet build needs its own reactions or a port. |
| R8 | Will judges see a "Linktree clone"? | **PENDING** | Mitigation: the demo opens on an empty official `/u/` page that Noren fills. Needs real feedback. |

## New finding: upgrades of per-user home realms (design risk, unresolved)

A deployed realm path cannot be changed. Each user's `r/<you>/home` is fixed once live, so new Noren features cannot reach old pages unless:
- the home realm stores **data and layout as state** (moul's `r/moul/home` does this: "the layout is itself an entry", so a change is a transaction, not a redeploy), and
- rendering and feature logic live somewhere the home realm reaches at a **fixed path**.

Options to evaluate before building:
1. **Minimal home realm.** It holds only owner-gated data; `Render` calls a fixed hub realm's non-crossing render function. New features need a new hub version, and old homes keep the old hub. Partial.
2. **Versioned renderer registry** in the hub, switchable by a governance key. This means calling code chosen at runtime, which the security guide (§3 (C), §5.3) warns about. Only acceptable with a DAO whitelist. Needs an audit.
3. **Accept versioned homes** (`home` → users redeploy at `home/v2`). gnoweb only reads `/home`, so this breaks the official profile. Rejected.

→ Needs a design spike plus `gno-audit` before the hub is written.

**Update (same day): a precedent exists.** `gno.land/r/moul/home` on mainnet (source read via `gno_read`):
- Content and layout are **slots** in an `avl.Tree`. `Set` / `Append` / `Delete` are admin-gated crossing functions, so editing a paragraph or the layout is one transaction, not a redeploy. `p/moul/dynreplacer` fills `:slug:` placeholders in a single pass, with no recursion.
- `gnomod.toml` declares **`private = true`**, which "lets the creator re-add the package at this path". A redeploy re-runs `init()` and resets state, and an off-chain tool (`tools/gnohome`) pushes the slots back. `Manifest()` returns a per-slot sha256 so the tool knows what to re-push.
- Caveat in its tests: a private realm that hands one of its own **objects** to another realm panics at runtime ("cannot persist object from the private realm"). Only strings may cross. `gno lint` does not catch this.
- Caveat from the storage-deposit doc: re-uploading a private package locks a new deposit and releases none (issue #6248).

**Proposed answer for Noren:** each `r/<you>/home` is `private = true`, stores slots (profile, links, layout) and exchanges only strings with the hub. The Noren editor keeps the source of truth and can redeploy plus re-push when a new home template ships. **Spike result: PASS on onyx (2026-12-08).**
- v1 of `gno.land/r/g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d/privspike` (`private = true`): tx `58fe06b45734f5467771c416503f904f7141901a9ab69b9961bb750a05378f90`, height 1715435, `live` immediately. Render = "version 1".
- v2 at the same path, same key: tx `ea5bf67b39280ddefc3d17170da5451abb2d28f331ee0399a11f630a82bf7c64`, height 1715446. Reported `redeploy_parked`; the first read still served "version 1".
- About a minute later, `gno_render` returned **"version 2"**: the redeploy was enabled.
- Note: `contribs/gpao/README.md` says "A redeploy parked over a live private realm is not verified again". Observed behaviour on onyx today contradicts that line, or another approver handled it. Treat the time to go live as variable, and re-check on mainnet before relying on it there (NOT VERIFIED on mainnet).
- Not yet tested: state reset on redeploy plus slot re-push (the spike holds no state).

## Required docs read (before writing any Gno)
- Read: `gno-interrealm.md`, `effective-gno.md`, `gno-security-guide.md`, `gno-ai-contract-review.md` (11-case checklist), `gno-testing.md` (unit, example and filetest directives `PKGPATH`, `SEND`, `Output`, `Error`, `Events`, `Storage`).
- Outline only: `gno-packages.md`, `go-gno-compatibility.md`. Read both in full before writing the hub.

## Tooling notes
- `gno_key_generate` on Windows reports `sync dir … Access is denied`, but the key is written (`gno_key_list` shows it). A gnomcp Windows fsync bug, harmless here.
- Agent key used for the spike: `g176nfw8ucuyrv7kpdzjqugx4zvuj8g2f8dwud5d` (testnet only, faucet-funded).
