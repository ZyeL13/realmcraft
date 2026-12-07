# RealmCraft — VPS Deployment Runbook (Onyx testnet)

**Status: SSH WORKS (with the `-i` flag) — VPS path verified 30 Nov 2026 ~16:13 WIB.**

- Frozen tree: HEAD `8bc1621992cc923d8919546974fcd8595234b570` (99/99 tests).
  Re-verify on the VPS before deploying: `git rev-parse HEAD` must print
  that hash. (Phase-3 docs HEAD; the earlier frozen verified HEAD was
  `6ad363ce0599d73e7fc5c38baf67ab7201ac84ce`.)
- **SSH from this VM to the VPS WORKS — but ONLY with `-i`.** Root cause
  found 30 Nov 2026 ~16:12 WIB: the ssh client runs as root, so default
  key lookup uses `/root/.ssh/` (ignoring `$HOME=/home/hatch`) — auth
  failed with `Permission denied (publickey,password)` even though the
  key was present 4x in `/root/.ssh/authorized_keys` (5x after a
  re-append). The earlier "SSH FAILS" diagnosis was wrong: the key was
  authorized all along; the client just never offered it.
  **Working invocation (always use the `-i` flag):**
  `ssh -o BatchMode=yes -o ConnectTimeout=12 -i /home/hatch/.ssh/id_ed25519 -o ProxyCommand="python3 /home/hatch/workspace/ssh_proxy.py %h %p" root@43.156.211.27 <cmd>`
  For scp/rsync use the same `-i` + `-o ProxyCommand` (helpers:
  `~/workspace/ssh-vps.sh` for ssh; the rsync `-e` wrapper
  `~/workspace/ssh-vps-rsync.sh` failed in practice on 30 Nov 2026 —
  the tar-over-SSH pipe in §2 is the proven copy method).
- **VPS preflight VERIFIED 30 Nov 2026 ~16:13 WIB** (re-verified by the
  deploy coordinator): Ubuntu 22.04.5 LTS, 2 vCPU, 3.6 GB RAM (1.9 GB
  avail, load 0.13–0.25), 29 GB disk free on `/`, git + curl present,
  go/gno/gnokey NOT installed, no `~/.gnokey`, Onyx RPC reachable from
  the VPS (`curl .../status` → `onyx-1`, height `1520891`,
  `catching_up: false`).
- **authorized_keys deduped 30 Nov 2026:** the `hatch` key appeared 5x;
  `sort -u` reduced the file to 2 lines (the exact expected key present
  exactly 1x — verified by full-key grep — plus one other distinct
  `ssh-ed25519 hatch` key, left alone). Mode 600. Re-test SSH after any
  future key change.
- **Resource note:** the VPS is shared by sq-alpha + Hermes gateway
  (~400 MB) + makefun record node (~350 MB) + WhatsApp bridge +
  Tencent YDEyes on 2 vCPU / 3.6 GB RAM. Deploy is a short burst and is
  fine; do NOT run a long-lived `gnodev` local chain there (RAM is
  tight — kswapd0 has 61 h cumulative CPU — and the smoke test belongs
  on the dev VM, not the deploy host).
- This runbook is written so zyel (or an agent, once SSH auth is fixed)
  can execute it on the VPS. Steps marked **[USER-ONLY]** must be done by
  zyel himself, interactively, in his own terminal/browser.

Target: Onyx testnet — chain-id `onyx-1`, RPC
`https://rpc.onyx.testnets.gno.land:443`, faucet
`https://faucet.gno.land`, web `https://latest.testnets.gno.land`.
Live-chain reference (from this VM via curl, 30 Nov 2026 ~15:53 WIB):
`network: onyx-1`, height `1520522`, `catching_up: false`.

Companion docs: `docs/DEPLOYMENT.md` (commands, deploy order),
`docs/DEPLOYMENT_VERIFICATION.md` (flag/order verification log).

---

## 0. SSH access — RESOLVED 30 Nov 2026 (was "Unblock SSH", now reference)

SSH **works** from this VM. The only requirement is the `-i` flag
(see header): the ssh client runs as root and looks in `/root/.ssh/`,
so without `-i /home/hatch/.ssh/id_ed25519` it never offers the right
key and fails with `Permission denied (publickey,password)` even
though the key is authorized. Re-test any time with:

  `bash ~/workspace/ssh-vps.sh 'echo SSH_OK; hostname'`

Expected: `SSH_OK` + `VM-0-13-ubuntu`. If it ever says `Permission
denied` again, do NOT guess passwords or generate new keys — check
first that `/root/.ssh/authorized_keys` still contains the `hatch`
key (see header: dedupe note) and that the `-i` flag was passed.
Fallback if agent SSH is ever unavailable: zyel runs the runbook
himself in a terminal on the VPS, pasting outputs back.

## 1. VPS preflight (read-only, run on the VPS)

```sh
hostname; cat /etc/os-release | head -3; uname -m
df -h / /root
free -h
go version; gno version; gnokey version; git --version; curl --version | head -1
ls -ld ~/.gnokey ~/.config/gno 2>&1   # existence ONLY — never read, copy, or print key material
```

Expected / required:

| Check | Need | Why |
|---|---|---|
| OS | Ubuntu 22.04.5 LTS (or any modern Linux x86_64) | Expected host; anything else, note it and continue only if Go builds |
| Disk | ≥ 2 GB free on `/` (gno source ~200 MB + Go toolchain ~500 MB + build cache) | `df -h` — record the free figure |
| RAM | ≥ 2 GB (Go build of gno) | `free -h` — record it |
| Onyx RPC from VPS | **must work** — this is the whole point of the VPS | §1.1 below |
| `~/.gnokey` / `~/.config/gno` | report existence only | If a keybase already exists, note it; do NOT run `gnokey list` output into chat, do NOT print addresses beyond what the deploy needs, never print mnemonics |

### 1.1 Onyx RPC reachability FROM the VPS (the decisive check)

```sh
curl -s --max-time 20 https://rpc.onyx.testnets.gno.land:443/status
```

Expected: JSON containing `"network":"onyx-1"` and a recent
`latest_block_height` (reference: `1520522` at 30 Nov 2026 ~15:53 WIB;
any height close to the live tip counts — check
`sync_info.catching_up` is `false`). To print just the fields:

```sh
curl -s --max-time 20 https://rpc.onyx.testnets.gno.land:443/status \
  | python3 -c "import json,sys; d=json.load(sys.stdin); r=d['result']; print(r['node_info']['network'], r['sync_info']['latest_block_height'], r['sync_info']['catching_up'])"
```

Expected output shape: `onyx-1 <height> False`.

- **If curl fails / times out on the VPS:** the VPS has no usable egress
  to the RPC — stop, report the exact error. `gnokey` will fail the same
  way (it dials directly; see §6 failure modes).
- **If curl works on the VPS but `gnokey` later fails with
  `tls: first record does not look like a TLS handshake`:** that is the
  Phase-2 proxy-blindness symptom — it means gnokey's traffic is being
  intercepted by a proxy on that host. Re-check with
  `env | grep -i proxy` on the VPS; gnokey ignores proxy env vars, so a
  proxy in the path is fatal for gnokey even when curl works.

## 2. Copy the RealmCraft tree to the VPS

Source tree: `~/workspace/realmcraft/` on this VM. Copy size without
the excluded dir: **~3.0 MB** total on the VPS (tracked files + `.git` +
tracked `.smoke-runs/` evidence). The only exclusion is mandatory:

- `.toolchain/` — **142 MB** of built gno/gnokey/gnodev binaries. Do NOT
  copy; rebuild on the VPS (§3). (Also gitignored.)

`.smoke-runs/` (~668 KB) is tracked in git, so it MUST be copied too —
excluding it would make `git status` on the VPS dirty. **Proven copy
method (30 Nov 2026): tar over the SSH pipe** (the rsync `-e` wrapper
`~/workspace/ssh-vps-rsync.sh` failed in practice — rsync's rsh
invocation does not compose with the proxy wrapper):

```sh
# From this VM (SSH works, see §0):
cd ~/workspace/realmcraft
tar --exclude=.toolchain -czf - . \
  | bash ~/workspace/ssh-vps.sh 'mkdir -p /root/realmcraft && tar -xzf - -C /root/realmcraft'
```

Alternative (unproven — if rsync is preferred, the `-e` command MUST
include `-i /home/hatch/.ssh/id_ed25519` or auth fails, §0):

```sh
rsync -avz --exclude=.toolchain/ \
  -e "ssh -i /home/hatch/.ssh/id_ed25519 -o ProxyCommand='python3 /home/hatch/workspace/ssh_proxy.py %h %p'" \
  /home/hatch/workspace/realmcraft/ root@43.156.211.27:/root/realmcraft/
```

Then, **on the VPS**, verify the copy:

```sh
cd /root/realmcraft
git rev-parse HEAD        # MUST print 8bc1621992cc923d8919546974fcd8595234b570
git status --short        # expect clean (empty output)
ls .toolchain 2>&1        # expect "No such file or directory" — correct, it is rebuilt in §3
```

Note: `scripts/deploy.sh` contains a `gnokey`-binary-exists check
(committed in Phase 3) that prints
`BLOCKED: gnokey not found at <path> (set GNOKEY=/path/to/gnokey).`
before the key checks. Do not commit from the VPS.

## 3. Toolchain install on the VPS

Exact versions — do not substitute:

- **Go ≥ 1.25.9.** `gno-src/go.mod` says `go 1.25.9`. The local tarball
  `~/workspace/.go-install/go.tar.gz` is **Go 1.24.6 — too old on its
  own**; it only worked locally because `GOTOOLCHAIN=auto` auto-downloaded
  go1.25.9 (cached at `~/go/pkg/mod/golang.org/toolchain@v0.0.1-go1.25.9.linux-amd64`).
  On the VPS, install **Go 1.25.9 directly** (cleanest):
  ```sh
  cd /tmp
  curl -LO https://go.dev/dl/go1.25.9.linux-amd64.tar.gz
  sudo rm -rf /usr/local/go && sudo tar -C /usr/local -xzf go1.25.9.linux-amd64.tar.gz
  echo 'export PATH=/usr/local/go/bin:$PATH' >> ~/.bashrc
  export PATH=/usr/local/go/bin:$PATH
  go version   # MUST print: go version go1.25.9 linux/amd64
  ```
  Fallback if go.dev is unreachable from the VPS: copy the local
  go1.24.6 tarball over (`scp` the 78 MB `go.tar.gz`), install it the
  same way, then `export GOTOOLCHAIN=auto` so the first `make` downloads
  go1.25.9 automatically (needs VPS egress to `go.dev` / `proxy.golang.org`).
  Verify with `go version` afterwards — if it still prints 1.24.6, the
  auto-download did not happen; do not proceed.
- **gno v1.8.0, commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`.**
  Preferred: clone on the VPS (needs VPS egress to github.com):
  ```sh
  cd /root
  git clone --branch v1.8.0 --depth 1 https://github.com/gnolang/gno gno-src
  cd gno-src && git rev-parse HEAD   # MUST print fc79041f4cd1a7b3ed4b316dc5ac14162eb78730
  ```
  Fallback if github.com is unreachable from the VPS: `scp -r` the local
  `~/workspace/gno-src/` (196 MB) to `/root/gno-src` and verify the same
  `git rev-parse HEAD`.
- **Build gnokey (+ gno) on the VPS:**
  ```sh
  cd /root/gno-src
  make install.gnokey install.gno
  # installs to ~/go/bin by default; verify:
  ~/go/bin/gnokey version   # MUST print: gnokey version: v1.8.0
  ~/go/bin/gno version      # MUST print: gno version: v1.8.0
  ```
  If `make` fails, record the exact error — do not improvise other tags
  or commits. (Local reference: the same source + Go 1.25.9 produced
  the working `.toolchain/` binaries on this VM.)
- **Point deploy.sh at the VPS-built binary.** `scripts/deploy.sh`
  defaults `GNOKEY` to `<repo>/.toolchain/gnokey`, which does not exist
  on the VPS (excluded in §2). Either export it per-run:
  ```sh
  export GNOKEY=/root/go/bin/gnokey
  ```
  or install the binaries into the repo's toolchain dir:
  ```sh
  mkdir -p /root/realmcraft/.toolchain
  cp /root/go/bin/gnokey /root/go/bin/gno /root/realmcraft/.toolchain/
  ```
  Without this, deploy.sh now refuses with the explicit message
  `BLOCKED: gnokey not found at /root/realmcraft/.toolchain/gnokey
  (set GNOKEY=/path/to/gnokey).` (exit 1) instead of the old misleading
  "no gnokey keys" message.

## 4. Create the deploy key — [USER-ONLY, INTERACTIVE]

**Only zyel runs this, in his own terminal on the VPS (or any machine
with gnokey + direct egress). Never paste the output in chat, never
send it to the agent, never save it in a file.**

```sh
gnokey add realmcraft
```

What happens: gnokey prompts for a key password (twice), then prints a
**24-word mnemonic (seed phrase)** and the key's address (`g1…`).

- **Write the mnemonic down on paper / in a password manager, offline,
  immediately.** Anyone with it controls the key.
- **NEVER paste the mnemonic in chat, in a file, or to the agent.**
  The agent must never see it; if it appears on screen during a shared
  session, treat it as compromised and create a fresh key.
- The key password is also yours alone; gnokey prompts for it at deploy
  time — never put it in a file or an env var.
- Record only this in the deployment log: the key **name**
  (`realmcraft`) and the **address** (`g1…`) — addresses are public
  identifiers and are safe to share.

Verify the key exists (names/addresses only):

```sh
gnokey list
```

## 5. Fund the key — [USER-ONLY, BROWSER]

1. Open `https://faucet.gno.land` in a browser.
2. Pick the **Onyx Faucet** (listed Available; chain onyx-1).
3. Paste the `g1…` address from §4, submit, wait for confirmation.
4. No wallet connect / signing / payment is involved — if the page asks
   for any of those, stop; it is not the faucet flow.

## 6. Balance check (on the VPS)

```sh
gnokey query bank/balances/<address> -remote https://rpc.onyx.testnets.gno.land:443
```

- This exact form was re-verified against `gnokey query --help` on
  30 Nov 2026: `query [flags] <path>` takes **exactly one positional
  argument** (the query path). `gnokey query auth <address>` (two
  positionals) is invalid and prints usage, exit 1.
- Expected: JSON containing a non-zero `ugnot` amount. The account
  query form is `gnokey query auth/accounts/<address> -remote <rpc>`.
- If this fails with `tls: first record does not look like a TLS
  handshake` while `curl` to the same RPC works (§1.1), gnokey cannot
  reach the RPC from this host (proxy interception) — the deploy cannot
  run here; see §1.1.
- `scripts/deploy.sh` also performs this check itself: a confirmed
  zero/empty balance refuses the run (`BLOCKED: key … has no ugnot
  balance.`, exit 1); an unreachable RPC only warns and continues,
  because the first `addpkg` simulation is the authoritative check.

## 7. Pre-deploy gate (on the VPS, in the repo)

```sh
cd /root/realmcraft
export PATH=/root/realmcraft/.toolchain:$PATH   # or wherever gno lives (§3)
gno fmt -diff ./...   # must exit 0 (no diffs); plain `gno fmt` only prints, it does NOT rewrite
gno lint ./...
gno test ./...        # must be green on the exact tree being deployed (frozen HEAD: 99/99)
```

Do not deploy if the gate is not green on the VPS tree.

## 8. Deploy

```sh
cd /root/realmcraft
# Dry run first — simulates all 10 packages, broadcasts nothing
# (needs the funded key: signing precedes simulation).
DRY_RUN=1 KEY=realmcraft ./scripts/deploy.sh
```

Expected dry-run output: ten `=== addpkg gno.land/… ===` blocks, then
`=== dry run done (nothing broadcast). Re-run without DRY_RUN=1 to deploy.`
**Read the deposit/gas each simulation reports.** If a package reports
insufficient deposit, raise the ceiling and re-run, e.g.
`MAX_DEPOSIT=2000000ugnot DRY_RUN=1 KEY=realmcraft ./scripts/deploy.sh`.
The starting ceiling (`1000000ugnot`) is a Phase-1 starting value, not
a measured requirement — the simulation output at deploy time governs.
Record the value actually used in `docs/DEPLOYMENT.md`'s deployment log.

Then the real deploy (gnokey prompts for the key password per tx):

```sh
KEY=realmcraft ./scripts/deploy.sh
```

Deploy order (valid topological order, re-verified 30 Nov 2026 against
the real non-test import graph — see §9):

1. `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/types` — `p/game_types`
2. `gno.land/p/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/rules` — `p/game_rules`
3. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players` — `realms/r2-players`
4. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/artifacts` — `realms/r4-artifacts`
5. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/cultivation` — `realms/r3-cultivation`
6. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/techniques` — `realms/r5-techniques`
7. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects` — `realms/r6-sects`
8. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/crafting` — `realms/r7-crafting`
9. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/quests` — `realms/r8-quests`
10. `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` — `realms/r1-world`

Confirm each `addpkg` lands before the next (a later realm's import of
an undeployed path fails). A failed deploy leaves the path free —
re-run with the corrected value. Record every tx hash + deposit used
in `docs/DEPLOYMENT.md`.

Expected final output:

```
=== deployed. Verify at:
https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world
```

### deploy.sh refusal modes (exact strings, all exit 1)

| Situation | Message (stderr) |
|---|---|
| No `KEY=` set | `BLOCKED: set KEY=<gnokey key name>. No key was auto-created.` |
| `gnokey` binary missing (e.g. `.toolchain/` not copied, `GNOKEY` unset) | `BLOCKED: gnokey not found at <path> (set GNOKEY=/path/to/gnokey).` |
| Key name set but keybase empty | `BLOCKED: no gnokey keys on this machine (gnokey list is empty).` + `Create one with: gnokey add <name> (then fund it at https://faucet.gno.land)` |
| Key exists, confirmed zero balance | `BLOCKED: key <name> (<addr>) has no ugnot balance.` + `Fund it at https://faucet.gno.land, then re-run.` |
| Balance query unreachable | `WARNING: could not query balance …` (warns, continues — first simulation fails fast instead) |

All four were re-verified live on this VM on 30 Nov 2026 (no key exists
here, so the run stops at the refusal — nothing was broadcast).

## 9. Verify after deploy

Per realm (do `world` last, and the full walk after all ten):

```sh
# Render the world home — must return world markdown, not an error.
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world:').decode())")"
```

A live package returns base64 markdown in `result.response.Value`.
An undeployed package returns `ResponseBase.Error` with
`@type: /vm.InvalidPkgPathError` — that is what the chain answers today
for `gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/world` (verified 30 Nov 2026). Then walk the
demo in `docs/DEMO.md` end to end, and remove the frontend's NOT YET
DEPLOYED banner only after the live panel renders real data. Also check
each realm in the web browser:
`https://latest.testnets.gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/<name>` for
`players, artifacts, cultivation, techniques, sects, crafting, quests, world`.

### Deploy-order evidence (re-verified 30 Nov 2026)

Non-test (`*.gno` minus `*_test.gno`) imports, parsed from the actual
import blocks at frozen HEAD:

| Package | Imports (realmcraft only) |
|---|---|
| types | — |
| rules | types |
| players | rules, types |
| artifacts | rules, types |
| cultivation | players, rules, types |
| techniques | players, rules, types |
| sects | cultivation, players, rules, techniques, types |
| crafting | artifacts, players, rules, types |
| quests | artifacts, players, rules, sects, techniques, types |
| world | artifacts, cultivation, players, quests, rules, sects, techniques, types |

**Topological check: ZERO violations** — every package's imports are
deployed before it, including the `quests → techniques` edge
(techniques #6 < quests #9). Steps 4–6 (artifacts, cultivation,
techniques) are mutually independent and freely reorderable.

Caveat recorded, not a bug: the `cultivation ↔ techniques` cross-import
exists **only in `*_test.gno` files**
(`cultivation_test.gno` imports techniques;
`techniques_test.gno` imports cultivation). Test files are excluded from
the deployed package (v1.8.0 source: `gnovm/pkg/gnolang/store.go` skips
`IsTestFile` on load), so the cycle never reaches the chain. Note the
doc table in `docs/DEPLOYMENT.md` lists `sects` without `cultivation`
and `quests` without `crafting`/`cultivation` — the parse above is the
authoritative graph; the doc table is stale in those two rows and the
coordinator may align it. It does not affect the order (both deps are
deployed before their dependents either way).

## 10. Failure modes quick reference

| Symptom | Cause | Action |
|---|---|---|
| `Permission denied (publickey,password)` on SSH | This VM's key not authorized on VPS | §0 — zyel adds the key or runs the steps himself |
| `curl …/status` fails from VPS | VPS egress / RPC unreachable | Stop; report exact error; deploy cannot run there |
| `gnokey … tls: first record does not look like a TLS handshake` while curl works | gnokey ignores proxy env vars; traffic intercepted | Deploy host must have direct egress; check `env \| grep -i proxy` |
| `flag provided but not defined: -chain-id` | Wrong flag name | Real flag is `-chainid` (deploy.sh already uses it) |
| Bare `-send` swallowing the next flag | `-send` takes a coin amount value | Do not pass `-send` at all (deploy.sh doesn't) |
| `Key <name> not found` from `maketx addpkg` | Key missing on that host | §4 — create the key on the deploy host |
| Insufficient-deposit tx failure | `-max-deposit` ceiling too low | Raise `MAX_DEPOSIT`, re-run (path stays free) |
| `gno test` not green on VPS | Tree drifted from frozen HEAD | Stop; do not deploy; report the failing test |
| `gnokey --help` exits 1 | Normal — gnokey help exits 1 | Not an error (`gno --help` exits 0) |

## 11. VPS setup record — 30 Nov 2026 (deploy coordinator)

What is already done on the VPS (`/root/realmcraft/`, `/root/gno-src/`):

- Tree copied via tar-over-SSH: `git rev-parse HEAD` =
  `8bc1621992cc923d8919546974fcd8595234b570`, `git status` clean at
  copy time. The only later difference is this runbook itself
  (docs-only update, synced 30 Nov 2026; md5 matches the dev VM).
- Toolchain built from source on the VPS: Go 1.25.9
  (`/usr/local/go/bin/go`, tarball from go.dev), gno v1.8.0 at
  commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`
  (`/root/gno-src`, `--branch v1.8.0 --depth 1`),
  `gno version` / `gnokey version` both print `v1.8.0`.
  Binaries also copied to `/root/realmcraft/.toolchain/`, so
  `deploy.sh`'s default `GNOKEY=<repo>/.toolchain/gnokey` resolves —
  **no deploy.sh fix was needed**.
- Verification gate re-run ON the VPS tree: `gno fmt -diff ./...`
  exit 0, `gno lint ./...` exit 0, `gno test ./...` exit 0 —
  **99/99 test functions PASS** (verbose count, 0 FAIL).
- `DRY_RUN=1 ./scripts/deploy.sh` on the VPS: refuses as designed —
  `BLOCKED: set KEY=<gnokey key name>. No key was auto-created.`
  (exit 1). The gnokey-binary check passes (binary exists).
- `gnokey list` on the VPS is empty; no `~/.gnokey` exists.
  **No key was created, nothing funded, nothing broadcast.**
- No gnodev smoke run was done on the VPS (deliberate: 3.6 GB RAM
  shared with sq-alpha + Hermes + makefun record node; the smoke
  test stays on the dev VM).

**Exact remaining steps (user only, in order):**

1. On the VPS, interactively: `gnokey add realmcraft` — set a key
   password, write the 24-word mnemonic down offline immediately,
   **never paste it in chat or in any file** (§4).
2. Fund it: `https://faucet.gno.land` → Onyx Faucet → paste the
   `g1…` address (§5).
3. Verify: `gnokey query bank/balances/<address> -remote https://rpc.onyx.testnets.gno.land:443`
   — expect a non-zero `ugnot` amount (§6).
4. Say the word: the deploy runs from the VPS —
   `DRY_RUN=1 KEY=realmcraft ./scripts/deploy.sh` first (needs the
   funded key, simulates all 10 packages, broadcasts nothing),
   then `KEY=realmcraft ./scripts/deploy.sh` (§8). Record every tx
   hash + deposit in `docs/DEPLOYMENT.md`.
