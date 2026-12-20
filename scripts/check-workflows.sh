#!/usr/bin/env bash
# CI syntax and expression checks on Linux x64. No installer or repository write token.
set -euo pipefail
version=1.7.12
digest=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
tool=$(mktemp -d)
trap 'rm -f "$tool/actionlint" "$tool/archive"; rmdir "$tool"' EXIT
curl --proto '=https' --fail --silent --show-error --location --retry 2 \
  "https://github.com/rhysd/actionlint/releases/download/v$version/actionlint_${version}_linux_amd64.tar.gz" -o "$tool/archive"
echo "$digest  $tool/archive" | sha256sum --check -
tar xzf "$tool/archive" -C "$tool" actionlint
"$tool/actionlint" -shellcheck="" .github/workflows/*.yml
