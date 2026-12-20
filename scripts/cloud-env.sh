export CARGO_HOME=/workspace/.cargo RUSTUP_HOME=/workspace/.rustup PATH="/workspace/.cargo/bin:$PATH" XDG_CACHE_HOME=/workspace/.cache XDG_DATA_HOME=/workspace/.local/share XDG_STATE_HOME=/workspace/.local/state
root=/workspace/.tauri-linux
lib="$root/usr/lib/x86_64-linux-gnu"
export PKG_CONFIG_PATH="$lib/pkgconfig:$root/usr/share/pkgconfig"
export LD_LIBRARY_PATH="$lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LIBRARY_PATH="$lib"
export PATH="$root/usr/bin:$PATH"
if [[ -z "${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-}" && -x /usr/bin/chromium ]]; then
  export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium
fi
