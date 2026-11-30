# RealmCraft — VPS Deployment Runbook (Onyx testnet)

**Status: VPS PATH NOT YET VERIFIED — READ THIS FIRST.**

- Frozen tree: HEAD `6ad363ce0599d73e7fc5c38baf67ab7201ac84ce` (99/99 tests).
  Re-verify on the VPS before deploying: `git rev-parse HEAD` must print
  that hash.
- **SSH from this VM to the VPS FAILS.** Attempted 30 Nov 2026 ~15:51 WIB:
  `ssh -o ProxyCommand="python3 ~/workspace/ssh_proxy.py %h %p" root@43.156.211.27`
  → `Permission denied (publickey,password)` (exit 255). The proxy tunnel
  itself works (the server answered the SSH handshake); the failure is
  **authentication** — this VM's only key (`~/.ssh/id_ed25519`, pub
  `AAAAC3…TL6iLS`, "hatch") is not authorized on the VPS. Memory confirms
  the standing fact: *Muse has NO direct SSH access to the VPS; all VPS
  work is via zyel running commands / pasting output* (15–16 Nov 2026).
- **Consequence:** until zyel either (a) adds this VM's public key to
  `root@43.156.211.27:~/.ssh/authorized_keys`, or (b) runs the steps below
  himself on the VPS, **none of the VPS checks in §1 have been run**:
  Onyx RPC reachability from the VPS, OS/disk/RAM, and Go/gno presence
  are all **UNKNOWN**. Do not claim the VPS path works.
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

## 0. Unblock SSH (one-time, zyel only)

Pick exactly one:

- **Option A — authorize this VM's key (lets the agent do the VPS work).**
  On the VPS, append this line to `/root/.ssh/authorized_keys`:
  `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIKjVB/J11dcg9/x7K/y0o292KgsLx91uCtTgubTL6iLS hatch`
  Then, from this VM, re-test:
  `ssh -o ProxyCommand="python3 /home/hatch/workspace/ssh_proxy.py %h %p" -o ConnectTimeout=25 root@43.156.211.27 'echo SSH_OK; hostname'`
  Expected: `SSH_OK` + hostname. If it still says `Permission denied`,
  stop — do not guess passwords or generate new keys for the VPS.
- **Option B — zyel runs the runbook himself.** Skip to §1 and run each
  block in a terminal on the VPS, pasting outputs back.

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

Do this **after** SSH works (Option A) or from zyel's own machine
(Option B). Source tree: `~/workspace/realmcraft/` on this VM.
Copy size without the excluded dirs: **~1.4 MB** (752 KB tracked files +
680 KB `.git`). Exclusions are mandatory:

- `.toolchain/` — **142 MB** of built gno/gnokey/gnodev binaries. Do NOT
  copy; rebuild on the VPS (§3). (Also gitignored.)
- `.smoke-runs/` — ~350 KB of smoke-test evidence; tracked, but not
  needed on the VPS.

```sh
# From this VM (needs working SSH auth, §0 Option A):
rsync -avz --exclude=.toolchain/ --exclude=.smoke-runs/ \
  -e "ssh -o ProxyCommand='python3 /home/hatch/workspace/ssh_proxy.py %h %p'" \
  /home/hatch/workspace/realmcraft/ root@43.156.211.27:/root/realmcraft/

# Fallback if rsync is missing on either side (scp, same excludes by hand):
#   scp -o ProxyCommand="python3 /home/hatch/workspace/ssh_proxy.py %h %p" \
#       -r /home/hatch/workspace/realmcraft root@43.156.211.27:/root/
#   then on the VPS: rm -rf /root/realmcraft/.toolchain /root/realmcraft/.smoke-runs
```

Then, **on the VPS**, verify the copy:

```sh
cd /root/realmcraft
git rev-parse HEAD        # MUST print 6ad363ce0599d73e7fc5c38baf67ab7201ac84ce
git status --short        # expect clean except the deploy.sh fix (see below)
ls .toolchain 2>&1        # expect "No such file or directory" — correct, it is rebuilt in §3
```

Note: `scripts/deploy.sh` on this tree already contains one uncommitted
fix (30 Nov 2026): a `gnokey`-binary-exists check that prints
`BLOCKED: gnokey not found at <path> (set GNOKEY=/path/to/gnokey).`
before the key checks. That is the only working-tree change; the
coordinator integrates and commits it. Do not commit from the VPS.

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

1. `gno.land/p/realmcraft/types` — `p/game_types`
2. `gno.land/p/realmcraft/rules` — `p/game_rules`
3. `gno.land/r/realmcraft/players` — `realms/r2-players`
4. `gno.land/r/realmcraft/artifacts` — `realms/r4-artifacts`
5. `gno.land/r/realmcraft/cultivation` — `realms/r3-cultivation`
6. `gno.land/r/realmcraft/techniques` — `realms/r5-techniques`
7. `gno.land/r/realmcraft/sects` — `realms/r6-sects`
8. `gno.land/r/realmcraft/crafting` — `realms/r7-crafting`
9. `gno.land/r/realmcraft/quests` — `realms/r8-quests`
10. `gno.land/r/realmcraft/world` — `realms/r1-world`

Confirm each `addpkg` lands before the next (a later realm's import of
an undeployed path fails). A failed deploy leaves the path free —
re-run with the corrected value. Record every tx hash + deposit used
in `docs/DEPLOYMENT.md`.

Expected final output:

```
=== deployed. Verify at:
https://latest.testnets.gno.land/r/realmcraft/world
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
curl -s "https://rpc.onyx.testnets.gno.land:443/abci_query?path=vm/qrender&data=$(python3 -c "import base64;print(base64.b64encode(b'gno.land/r/realmcraft/world:').decode())")"
```

A live package returns base64 markdown in `result.response.Value`.
An undeployed package returns `ResponseBase.Error` with
`@type: /vm.InvalidPkgPathError` — that is what the chain answers today
for `gno.land/r/realmcraft/world` (verified 30 Nov 2026). Then walk the
demo in `docs/DEMO.md` end to end, and remove the frontend's NOT YET
DEPLOYED banner only after the live panel renders real data. Also check
each realm in the web browser:
`https://latest.testnets.gno.land/r/realmcraft/<name>` for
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
