# Verified APIs — RealmCraft / gno v1.8.0

Every API below was verified against **gnolang/gno tag v1.8.0, commit
`fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`** (2026-11-17), built with Go
1.25.9 (toolchain auto-downloaded from Go 1.24.6), and/or against the live
docs at docs.gno.land on 30 Nov 2026. Nothing in this file is assumed from
older Gno versions: v1.8.0 replaced the old `std.*` caller API with the
`realm`/`cross()` interrealm model, and several old tutorials are stale.

Toolchain: `gno version: v1.8.0`, `gnokey version: v1.8.0`.
Binaries: `~/workspace/realmcraft/.toolchain/{gno,gnokey}` (also
`~/workspace/.go-install/gno-bin/`). Source: `~/workspace/gno-src/`.

## 1. Crossing functions and the `realm` type

- A public mutating realm function declares `cur realm` as its FIRST
  parameter: `func Foo(cur realm, x int)`.
  Source: `gno-src/docs/resources/gno-interrealm.md` ("Crossing-Functions"),
  `gno-src/examples/gno.land/r/demo/defi/foo20/foo20.gno` (`func Faucet(cur
  realm)`), `gno-src/gnovm/adr/interrealm_v2.md`.
- Cross-realm call: `other.Foo(cross(cur), x)`. Same-realm crossing:
  `Foo(cross(cur), ...)`. Non-crossing call of a crossing function:
  `Foo(cur, ...)` — only valid within the same realm.
  Verified by probe: `/tmp/gnoexp` (beta calls alpha.Inc via cross(cur)),
  `gno test` green, 30 Nov 2026.
- `init(cur realm)` — realm init takes the realm value (foo20 pattern).
- `Render(path string) string` is a plain (non-crossing) function returning
  markdown. Source: foo20 `Render`, gnoblog `Render`.

## 2. Caller identity — use `cur.Previous()`, never `unsafe.OriginCaller()`

- `cur.Previous()` returns the immediate caller as a `realm` value with
  `.Address()`, `.PkgPath()`, `.IsUserCall()`, `.IsCode()`, `.IsUser()`,
  `.IsUserRun()`, `.IsEphemeral()`, `.String()`.
  Source: `gno-src/docs/resources/gno-interrealm.md` ("Captured Realm
  Values"), `gno-src/gnovm/stdlibs/chain/runtime/frame.gno` (Realm struct).
- `IsUserCall()` is true only when `PkgPath() == ""` (direct EOA MsgCall).
  `IsUser()` ALSO accepts ephemeral `/e/` run realms — do NOT use it for
  payment/auth gates.
  Source: `gno-src/AGENTS.md` ("Gno Security Semantics").
- `chain/runtime/unsafe.OriginCaller()` / `OriginSend()` exist but are
  tx.origin equivalents: a malicious intermediate realm can act as the EOA.
  They are quarantined in `chain/runtime/unsafe` precisely to make misuse
  greppable. We do not import that package anywhere.
  Source: `gno-src/gnovm/stdlibs/chain/runtime/unsafe/unsafe.gno`.
- `runtime.AssertOriginCall()` panics unless invoked via a direct MsgCall.
  Source: `gno-src/gnovm/stdlibs/chain/runtime/native.gno`. (Not used by
  RealmCraft: `cur.Previous().IsUserCall()` covers the same cases for us.)
- Realm values must never be persisted (storing one aborts the tx).
  We store only `Address()`/`PkgPath()` strings. Source: interrealm doc
  §"Realm values are never persisted".

## 3. Chain context

- `runtime.ChainHeight() int64`, `runtime.ChainID() string`,
  `runtime.ChainDomain() string` — injected natives in package
  `chain/runtime`. Source: `gno-src/gnovm/stdlibs/chain/runtime/native.gno`.
  Verified by probe (SetHeight/SkipHeights round-trip).
- `chain.PackageAddress(pkgPath string) address` — realm address derived
  from its path. Source: `gno-src/gnovm/stdlibs/chain/address.gno`.

## 4. Coins (banker) — NOT used for gameplay

- `chain/banker`: `NewReadonlyBanker() Banker`,
  `NewBanker(BankerType, rlm realm) Banker` with `BankerTypeReadonly`,
  `BankerTypeOriginSend`, `BankerTypeRealmSend`, `BankerTypeRealmIssue`;
  methods `GetCoins`, `GetCoin`, `SendCoins`, `TotalCoin`, `IssueCoin`,
  `RemoveCoin`. Source: `gno-src/gnovm/stdlibs/chain/banker/banker.gno`.
- RealmCraft gameplay uses NO GNOT payments (all actions are free apart
  from gas), so no banker is minted anywhere. This is a deliberate scope
  decision, documented in ARCHITECTURE.md.

## 5. Testing

- `gno test ./...` runs `*_test.gno` files; test functions take
  `(cur realm, t *testing.T)` in realms, `(t *testing.T)` in pure packages.
  Source: `gno-src/docs/resources/gno-testing.md`; foo20 tests.
- `testing.SetOriginCaller(addr)`, `testing.SetRealm(realm)`,
  `testing.NewUserRealm(addr)`, `testing.NewCodeRealm(pkgPath)`,
  `testing.SetHeight(n)`, `testing.SkipHeights(n)`,
  `testing.GetContext()/SetContext(...)`.
  Source: `gno-src/gnovm/tests/stdlibs/testing/context_testing.gno`.
- `revive(func(){...})` returns the cross-boundary abort value as `any`
  (type-assert to `string`). It does NOT catch panics from non-crossing
  calls made directly. Source: interrealm doc §panic()/revive().
  Verified by probe (`/tmp/gnoexp` unauthorized-caller abort test).
- **State persists across test functions in one `gno test` run**
  (package-level vars are not reset). Proven 30 Nov 2026 (player count
  carried between tests). Tests must assert relative changes.
- `gno fmt ./...`, `gno lint ./...`, `gno test ./...` all exist in v1.8.0
  (`gno --help`). `gno mod init <pkgpath>` writes `gnomod.toml`
  (`module = ...`, `gno = "0.9"`).

## 6. Workspaces and imports

- An empty `gnowork.toml` at the project root links local packages so
  `gno test` resolves cross-package imports by module path.
  Source: `gno-src/docs/resources/configuring-gno-projects.md`.
  Verified by probe (two realms + one pure package, `gno test ./...` green).
- Realm imports another realm by its module path, e.g.
  `"gno.land/r/realmcraft/players"`. Pure packages cannot import realms.
  Test files must import every package they name (imports are file-scoped).
  Verified by probe (missing import in `_test.gno` failed type-check).
- `gno.land/p/nt/...` helper packages (uassert, testutils, sanitize) live
  in the gno repo's `examples/` tree, NOT in an installed toolchain's
  resolvable set for external projects. RealmCraft therefore uses only the
  stdlib (`testing`, `strings`, `strconv`, `chain`, `chain/runtime`) plus
  its own packages. This is a deliberate dependency decision.

## 7. Networks (docs.gno.land, 30 Nov 2026)

- Current testnet: **Onyx**, chain-id **`onyx-1`**,
  RPC `https://rpc.onyx.testnets.gno.land:443`,
  `https://rpc.latest.testnets.gno.land:443` (alias to current testnet),
  web `https://latest.testnets.gno.land`, faucet `https://faucet.gno.land`.
  Mainnet: `gnoland-1`, `https://rpc.gno.land:443` (no faucet).
  Source: https://docs.gno.land/resources/gnoland-networks/,
  https://docs.gno.land/builders/getting-started/ (network table).
- Deploy: `gnokey maketx addpkg -pkgpath <path> -pkgdir <dir>
  -gas-fee 5000ugnot -gas-wanted 5000000 -max-deposit <amount>
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <key>`.
  Call: `gnokey maketx call -pkgpath <path> -func <Fn> -args ... <key>`.
  Verified from `gnokey maketx addpkg --help` / `call --help` (v1.8.0).
- Storage deposit: `addpkg` takes `-max-deposit`; the chain's default
  applies when none is declared. The exact deposit for our package sizes
  must be read from simulation output at deploy time, not pre-computed here.
  Source: `docs/resources/configuring-gno-projects.md` (`max_deposit`),
  `docs/resources/storage-deposit.md` (referenced; exact figures are
  chain-parameter dependent).

## 8. Gnolang limits vs Go (applies to this codebase)

- No goroutines, channels, `unsafe`, `net`, `os` in `.gno` files.
  Source: `gno-src/AGENTS.md`.
- `address` is a builtin type; `realm` is a uverse interface type.
- Map iteration, slices, structs, methods all work as in Go; panics abort
  the transaction (state reverts), which is why failure-with-cost mechanics
  return values instead of panicking (see CONTRACTS.md §0).
