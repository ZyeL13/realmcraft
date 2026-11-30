#!/usr/bin/env bash
# Run one Sol red-team review: run_sol.sh <name>
# Reads prompt .redteam/prompts-sol/<name>.txt, writes answer to
# .redteam/sol/<name>.md and provider diagnostics to <name>.stderr.log.
# Mints a FRESH hsurr: surrogate per run for XINGCHI_API_KEY; the real key
# is never in a file, an argument, or a log.
# Exit code is opencode's (non-zero on refusal/HTTP error).
# Usage: run_sol.sh <name>  OR  run_sol.sh --probe
set -u
BASE="$HOME/workspace/realmcraft/.redteam"
mkdir -p "$BASE/sol" "$BASE/prompts-sol"

if [ "${1:-}" = "--probe" ]; then
  PROMPT_TEXT="Reply with exactly: OK"
  OUT="$BASE/sol/probe.md"
  LOG="$BASE/sol/probe.stderr.log"
else
  NAME="${1:?usage: run_sol.sh <name>|--probe}"
  PROMPT_FILE="$BASE/prompts-sol/$NAME.txt"
  [ -f "$PROMPT_FILE" ] || { echo "no prompt: $PROMPT_FILE" >&2; exit 2; }
  PROMPT_TEXT="$(cat "$PROMPT_FILE")"
  OUT="$BASE/sol/$NAME.md"
  LOG="$BASE/sol/$NAME.stderr.log"
fi

export XINGCHI_API_KEY="$(python3 - <<'PYEOF'
import sys
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import dynamic_credential_entry
print(dynamic_credential_entry("custom.xingchi")["surrogate"])
PYEOF
)"
[ -n "$XINGCHI_API_KEY" ] || { echo "surrogate mint failed" >&2; exit 3; }

"$HOME/.local/bin/opencode" run --model xingchi/gpt-6.1-sol "$PROMPT_TEXT" < /dev/null > "$OUT" 2> "$LOG"
rc=$?
echo "sol exit=$rc out_bytes=$(wc -c < "$OUT" 2>/dev/null || echo 0)"
grep -iE "cost|tokens|usage" "$LOG" "$OUT" 2>/dev/null | tail -5
echo "--- stderr tail ---"
tail -20 "$LOG"
exit $rc
