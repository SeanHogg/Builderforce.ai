#!/usr/bin/env bash
# GitHub hosted Linux runners disallow unprivileged user namespaces.
# Set up only the network and mount as root. Run the supplied command as the caller.
set -euo pipefail
hosts="$1"
shift
exec sudo -n unshare --net --mount -- bash -ec '
  ip link set lo up
  sysctl -w net.ipv4.ip_unprivileged_port_start=0
  mount --bind "$1" /etc/hosts
  shift
  exec sudo -n -u "$SUDO_USER" -- env "$@"
' isolated "$hosts" "PATH=$PATH" "HOME=$HOME" "DISPLAY=${DISPLAY:-}" "XAUTHORITY=${XAUTHORITY:-$HOME/.Xauthority}" "$@"
