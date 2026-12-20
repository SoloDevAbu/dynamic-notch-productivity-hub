#!/usr/bin/env bash
# Read-only readiness check for the managed Debian x64 development image.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/cloud-env.sh
[[ "$(uname -sm)" == 'Linux x86_64' ]]
node -e 'if(process.versions.node.split(".")[0]!=="24")throw Error("Use Node 24")'
[[ "pnpm@$(pnpm --version)" == "$(node -p 'require("./package.json").packageManager')" ]]
rustup show active-toolchain | grep '^stable-'
rustc -V
cargo fmt --version
cargo clippy --version
cargo metadata --manifest-path src-tauri/Cargo.toml --format-version 1 --locked --offline >/dev/null
pkg-config --modversion webkit2gtk-4.1 gtk+-3.0 ayatana-appindicator3-0.1 librsvg-2.0
for cmd in xvfb-run xauth dbus-run-session bwrap; do command -v "$cmd" >/dev/null; done
node -e 'for(const name of ["vite","typescript","vitest","@tauri-apps/cli"])require.resolve(name);
require("node:fs").accessSync(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||require("@playwright/test").chromium.executablePath(),1)'
echo "Local toolchain and browser available. Run cloud-install.sh after dependency changes."
