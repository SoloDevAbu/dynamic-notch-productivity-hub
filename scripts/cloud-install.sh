#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "$(uname -sm)" == 'Linux x86_64' ]] || { echo 'Use the Debian x64 Cloud image' >&2; exit 1; }
node -e 'if(process.versions.node.split(".")[0]!=="24")throw Error("Use Node 24")'
source scripts/cloud-env.sh

if ! command -v rustup >/dev/null; then
  installer=$(mktemp)
  curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs -o "$installer"
  sh "$installer" -y --profile minimal --default-toolchain stable --no-modify-path
  rm -f "$installer"
fi

if ! rustup run stable rustc -V >/dev/null 2>&1; then
  rustup toolchain install stable --profile minimal
fi
rustup show active-toolchain | grep -q '^stable-' || rustup default stable
for component in rustfmt clippy; do
  binary=$component
  if [[ $component == clippy ]]; then binary=cargo-clippy; fi
  rustup which "$binary" >/dev/null 2>&1 || rustup component add "$component"
done

# Use a private Debian package cache on Cloud machines without system install access.
native_ready() {
  pkg-config --exists webkit2gtk-4.1 gtk+-3.0 ayatana-appindicator3-0.1 librsvg-2.0 || return 1
  for cmd in xvfb-run xauth dbus-run-session bwrap; do command -v "$cmd" >/dev/null || return 1; done
}
if ! native_ready; then
  mkdir -p "$root"/{lists/partial,archives/partial}
  echo 'deb https://deb.debian.org/debian trixie main' > "$root/debian.list"
  apt=(apt-get -o Dir::Etc::sourcelist="$root/debian.list" -o Dir::Etc::sourceparts=- -o Dir::State::lists="$root/lists" -o Dir::Cache::archives="$root/archives" -o Acquire::Languages=none)
  "${apt[@]}" update
  "${apt[@]}" -o Debug::NoLocking=true install --download-only --no-install-recommends -y libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev xvfb xauth dbus-daemon dbus-bin bubblewrap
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
native_ready
pnpm install --frozen-lockfile --prefer-offline
if [[ -z "${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-}" ]]; then
  # Ask the pinned Playwright install for its own revision, including headless shell.
  pnpm exec playwright install chromium
else
  test -x "$PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH"
fi
cargo fetch --locked --manifest-path src-tauri/Cargo.toml
