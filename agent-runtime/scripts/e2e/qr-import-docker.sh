#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
IMAGE_NAME="${BUILDERFORCE_AGENTS_QR_SMOKE_IMAGE:-${BUILDERFORCE_AGENTS_QR_SMOKE_IMAGE:-builderforce-qr-smoke}}"

echo "Building Docker image..."
# The repo is ONE pnpm workspace: the image builds from the repo root (its one lockfile).
docker build -t "$IMAGE_NAME" -f "$ROOT_DIR/scripts/e2e/Dockerfile.qr-import" "$ROOT_DIR/.."

echo "Running qrcode-terminal import smoke..."
docker run --rm -t "$IMAGE_NAME" node -e "import('qrcode-terminal').then((m)=>m.default.generate('qr-smoke',{small:true}))"
