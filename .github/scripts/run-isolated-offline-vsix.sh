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

sudo unshare --net --mount -- bash -s -- "$hosts" "$(id -un)" "$PATH" "$HOME" "$node" "$runner" "$launcher" "$vsix" <<'NAMESPACE'
set -euo pipefail
ip link set lo up
sysctl -w net.ipv4.ip_unprivileged_port_start=0
mount --bind "$1" /etc/hosts
user="$2"
user_path="$3"
user_home="$4"
shift 4
node="$1"
runner="$2"
launcher="$3"
vsix="$4"
for mode in normal injected; do
  option=()
  if [[ "$mode" == injected ]]; then option+=(--inject); fi
  sudo -u "$user" env "PATH=$user_path" "HOME=$user_home" BROWSER=/bin/true xvfb-run -a "$node" "$runner" \
    --vscode-executable "$launcher" --vsix "$vsix" --offline "${option[@]}"
done
NAMESPACE
