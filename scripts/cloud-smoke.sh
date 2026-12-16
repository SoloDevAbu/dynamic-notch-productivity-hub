#!/usr/bin/env bash
# Run after building the smoke binary. Keep host data read-only and networking off.
set -eo pipefail
cd "$(dirname "$0")/.."
source scripts/cloud-env.sh
libraries=/usr/lib/x86_64-linux-gnu
mounts=()
if [[ -x "$lib/webkit2gtk-4.1/WebKitNetworkProcess" ]]; then
  mounts=(--overlay-src "$libraries" --overlay-src "$lib" --ro-overlay "$libraries")
fi
node scripts/native-smoke.mjs bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /tmp \
  "${mounts[@]}" --unshare-net --setenv HOME /tmp --setenv XDG_CACHE_HOME /tmp/cache \
  --setenv XDG_DATA_HOME /tmp/data --setenv XDG_STATE_HOME /tmp/state \
  xvfb-run -a dbus-run-session --
