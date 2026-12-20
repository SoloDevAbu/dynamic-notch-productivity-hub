#!/usr/bin/env bash
# One private log per invocation. Use only for commands with non-sensitive output.
set -eu
(( $# )) || { echo 'Usage: bash scripts/quiet.sh command [args...]' >&2; exit 2; }
umask 077
log=$(mktemp "${TMPDIR:-/tmp}/notch-check.XXXXXXXX")
status=0
"$@" >"$log" 2>&1 || status=$?
printf '%s exited %s in %ss. Log %s\n' "$1" "$status" "$SECONDS" "$log"
if (( status )); then
  grep -im 5 -B 1 -A 4 -E 'error|failed|failure|panicked' "$log" || tail -20 "$log"
else
  tail -4 "$log"
fi
exit "$status"
