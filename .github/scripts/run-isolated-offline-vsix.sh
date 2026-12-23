#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 1 ]]; then
  echo "Usage: bash .github/scripts/run-isolated-offline-vsix.sh path/to/extension.vsix" >&2
  exit 2
fi

repo="$(cd "$(dirname "$0")/../.." && pwd)"
vsix="$(realpath "$1")"
runner="$repo/clients/vscode/out-integration/runTests.cjs"
node="$(command -v node)"
launcher="$("$node" "$runner" --prepare | tail -n 1)"
test -x "$launcher"

hosts="$(mktemp)"
trap 'rm -f "$hosts"' EXIT
cp /etc/hosts "$hosts"
printf '\n127.0.0.1 builderforce.ai api.builderforce.ai app.builderforce.ai www.builderforce.ai\n' >> "$hosts"

for mode in normal injected; do
  option=()
  if [[ "$mode" == injected ]]; then option+=(--inject); fi
  bash "$repo/.github/scripts/isolated-loopback.sh" "$hosts" env BROWSER=/bin/true xvfb-run -a "$node" "$runner" \
    --vscode-executable "$launcher" --vsix "$vsix" --offline "${option[@]}"
done
