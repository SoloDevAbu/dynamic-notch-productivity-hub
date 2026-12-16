#!/usr/bin/env bash
set -euo pipefail
cd /workspace/dynamic-notch-productivity-hub
source scripts/cloud-env.sh

if ! command -v rustc >/dev/null; then
  installer=$(mktemp)
  curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs -o "$installer"
  sh "$installer" -y --profile minimal --default-toolchain stable --no-modify-path
  rm -f "$installer"
fi

# Use a private Debian package cache on Cloud machines without system install access.
if ! pkg-config --exists webkit2gtk-4.1 gtk+-3.0 ayatana-appindicator3-0.1 || ! command -v xvfb-run >/dev/null; then
  mkdir -p "$root"/{lists/partial,archives/partial}
  echo 'deb https://deb.debian.org/debian trixie main' > "$root/debian.list"
  apt=(apt-get -o Dir::Etc::sourcelist="$root/debian.list" -o Dir::Etc::sourceparts=- -o Dir::State::lists="$root/lists" -o Dir::Cache::archives="$root/archives" -o Acquire::Languages=none)
  "${apt[@]}" update
  "${apt[@]}" -o Debug::NoLocking=true install --download-only --no-install-recommends -y libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev xvfb xauth dbus-daemon bubblewrap
  for deb in "$root"/archives/*.deb; do dpkg-deb -x "$deb" "$root"; done
  lib="$root/usr/lib/x86_64-linux-gnu"
  for link in "$lib"/*.so; do
    if [[ -L "$link" && ! -e "$link" ]]; then
      target=$(basename "$(readlink "$link")")
      if [[ -e "/usr/lib/x86_64-linux-gnu/$target" ]]; then
        ln -sf "/usr/lib/x86_64-linux-gnu/$target" "$link"
      fi
    fi
  done
  sed -i "s|^prefix=/usr|prefix=$root/usr|" "$lib"/pkgconfig/*.pc "$root"/usr/share/pkgconfig/*.pc
fi
pkg-config --modversion webkit2gtk-4.1
test -x "$PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"
pnpm install --frozen-lockfile
cargo fetch --locked --manifest-path src-tauri/Cargo.toml --target x86_64-unknown-linux-gnu
