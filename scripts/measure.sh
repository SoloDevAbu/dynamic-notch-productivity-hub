#!/usr/bin/env bash
set -eo pipefail
cd "$(dirname "$0")/.."
source scripts/cloud-env.sh
libraries=/usr/lib/x86_64-linux-gnu
mounts=()
if [[ -x "$lib/webkit2gtk-4.1/WebKitNetworkProcess" ]]; then
  mounts=(--overlay-src "$libraries" --overlay-src "$lib" --ro-overlay "$libraries")
fi
bwrap --unshare-pid --unshare-net --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp \
  "${mounts[@]}" --setenv HOME /tmp --setenv NOTCH_BENCH isolated --setenv XDG_CONFIG_HOME /tmp/config \
  --setenv XDG_CACHE_HOME /tmp/cache --setenv XDG_DATA_HOME /tmp/data --setenv XDG_STATE_HOME /tmp/state \
  xvfb-run -a dbus-run-session -- python3 scripts/measure.py "${1:-src-tauri/target/release/dynamic-notch}"
