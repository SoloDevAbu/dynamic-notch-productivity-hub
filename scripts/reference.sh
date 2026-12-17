#!/usr/bin/env bash
# Run after packaging. Only the disposable, pinned reference checkout is instrumented.
set -eo pipefail
cd perf-reference
test "$(git rev-parse HEAD)" = "ca24b7027bb7491752514e3158f678a19df0d09d"
pnpm install --frozen-lockfile
pnpm build
PERF_EXTENDED=false node ../scripts/browser-perf.mjs
cp reports/perf/browser.json ../reports/perf/browser-before.json
cp ../src-tauri/notices/THIRD-PARTY.txt src-tauri/notices/
printf '\n#[cfg(test)]\nmod performance;\n' >> src-tauri/src/hub/mod.rs
sed 's/files::shelf_thumbnail(path.clone())/files::thumbnail(path.clone(), false)/g' ../src-tauri/src/hub/performance.rs > src-tauri/src/hub/performance.rs
cargo test --locked --release --target "$1" --target-dir ../src-tauri/target --manifest-path src-tauri/Cargo.toml performance_fixture -- --ignored
cp reports/perf/database.json ../reports/perf/database-before.json
