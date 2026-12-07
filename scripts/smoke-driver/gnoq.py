#!/usr/bin/env python3
"""RealmCraft gnodev smoke-test driver helpers.

Pure-stdlib helpers used by scripts/smoke-gnodev.sh:
  - Go int64-faithful BreakthroughRoll (p/game_rules/rules.gno)
  - find a run of consecutive heights whose roll outcome matches a want
  - chain reads over HTTP: /status height, vm/qrender, vm/qeval

Usage:
  gnoq.py height <rpc>                                   -> latest height (int)
  gnoq.py roll <height> <addr> <attempts>                -> roll 0..99
  gnoq.py find-run <rpc> <addr> <attempts> <chance> <win|lose> <runlen>
                                                         -> first height of a run
  gnoq.py render <rpc> <pkgpath> <path>                  -> decoded markdown
  gnoq.py qeval <rpc> <expr>                             -> decoded result string
  gnoq.py qeval-json <rpc> <expr>                        -> decoded JSON result

Roll semantics (must match rules.BreakthroughRoll exactly):
  h = height; for each byte b of the bech32 address string: h = h*31 + b
  (int64 wraparound); h += attempts*101; if h < 0: h = -h; return h % 100
  (Go % keeps the dividend's sign; after the negation h >= 0 except the
  2**63 edge, which is handled with Go-style remainder.)
"""
import base64
import json
import sys
import urllib.parse
import urllib.request

MASK = (1 << 64) - 1
SIGN = 1 << 63


def to_i64(x):
    x &= MASK
    return x - (1 << 64) if x >= SIGN else x


def go_mod(a, b):
    r = abs(a) % b
    return -r if a < 0 else r


def breakthrough_roll(height, addr, attempts):
    h = to_i64(height)
    for b in addr.encode():
        h = to_i64(h * 31 + b)
    h = to_i64(h + attempts * 101)
    if h < 0:
        h = to_i64(-h)
    return go_mod(h, 100)


def http_get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.loads(r.read().decode())


def chain_height(rpc):
    return int(http_get("http://%s/status" % rpc)["result"]["sync_info"]
               ["latest_block_height"])


def abci_query(rpc, path, data):
    enc = urllib.parse.quote(base64.b64encode(data.encode()).decode(),
                             safe="")
    url = "http://%s/abci_query?path=%s&data=%s" % (rpc, path, enc)
    res = http_get(url)["result"]["response"]
    # tm2 RPC shape: response.{ResponseBase:{Error,Data,...}, Value, Height}.
    # The query payload is ResponseBase.Data (base64); an error is
    # ResponseBase.Error (object or null).
    base = res.get("ResponseBase", {})
    err = base.get("Error")
    if err:
        raise SystemExit("abci_query %s failed: %s" % (path, err))
    raw = base64.b64decode(base.get("Data") or res.get("Value") or "").decode()
    return int(res.get("Height", 0)), raw


def main(argv):
    cmd = argv[1]
    if cmd == "height":
        print(chain_height(argv[2]))
    elif cmd == "roll":
        print(breakthrough_roll(int(argv[2]), argv[3], int(argv[4])))
    elif cmd == "find-run":
        rpc, addr = argv[2], argv[3]
        attempts, chance = int(argv[4]), int(argv[5])
        want_win = argv[6] == "win"
        runlen = int(argv[7])
        start = chain_height(rpc) + 2
        for h in range(start, start + 1200):
            ok = True
            for k in range(runlen):
                roll = breakthrough_roll(h + k, addr, attempts)
                good = roll < chance if want_win else roll >= chance
                if not good:
                    ok = False
                    break
            if ok:
                print(h)
                return
        raise SystemExit("no %d-block run found in 1200 blocks" % runlen)
    elif cmd == "render":
        _, raw = abci_query(argv[2], "vm/qrender",
                            "%s:%s" % (argv[3], argv[4]))
        sys.stdout.write(raw)
    elif cmd == "qeval":
        _, raw = abci_query(argv[2], "vm/qeval", argv[3])
        sys.stdout.write(raw)
    elif cmd == "qeval-json":
        _, raw = abci_query(argv[2], "vm/qeval_json", argv[3])
        sys.stdout.write(raw)
    else:
        raise SystemExit("unknown command: %s" % cmd)


if __name__ == "__main__":
    main(sys.argv)
