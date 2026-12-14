#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
REPO_ROOT=$(cd "$ROOT/.." && pwd)  # monorepo root: apps/macos lives here, not under agent-runtime/
ZIP=${1:?"Usage: $0 Builderforce-<ver>.zip"}
FEED_URL=${2:-"https://raw.githubusercontent.com/SeanHogg/Builderforce.ai/main/agent-runtime/appcast.xml"}
PRIVATE_KEY_FILE=${SPARKLE_PRIVATE_KEY_FILE:-}
if [[ ! -f "$PRIVATE_KEY_FILE" || ! -r "$PRIVATE_KEY_FILE" ]]; then
  echo "Set SPARKLE_PRIVATE_KEY_FILE to a readable Sparkle Ed25519 private key file." >&2
  exit 1
fi
if [[ ! -f "$ZIP" ]]; then
  echo "Zip not found: $ZIP" >&2
  exit 1
fi

ZIP_DIR=$(cd "$(dirname "$ZIP")" && pwd)
ZIP_NAME=$(basename "$ZIP")
ZIP_BASE="${ZIP_NAME%.zip}"
VERSION=${SPARKLE_RELEASE_VERSION:-}
if [[ -z "$VERSION" ]]; then
  if [[ "$ZIP_NAME" =~ ^Builderforce-([0-9]+(\.[0-9]+){1,2}([-.][^.]*)?)\.zip$ ]]; then
    VERSION="${BASH_REMATCH[1]}"
  else
    echo "Could not infer version from $ZIP_NAME; set SPARKLE_RELEASE_VERSION." >&2
    exit 1
  fi
fi

TMP_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$TMP_DIR"
  if [[ -n "${NOTES_HTML:-}" && "${KEEP_SPARKLE_NOTES:-0}" != "1" ]]; then
    rm -f "$NOTES_HTML"
  fi
}
trap cleanup EXIT
cp -f "$ZIP" "$TMP_DIR/$ZIP_NAME"
if [[ -f "$ROOT/appcast.xml" ]]; then
  cp -f "$ROOT/appcast.xml" "$TMP_DIR/appcast.xml"
fi

NOTES_HTML="${ZIP_DIR}/${ZIP_BASE}.html"
if [[ -x "$ROOT/scripts/changelog-to-html.sh" ]]; then
  "$ROOT/scripts/changelog-to-html.sh" "$VERSION" >"$NOTES_HTML"
else
  echo "Missing scripts/changelog-to-html.sh; cannot generate HTML release notes." >&2
  exit 1
fi
cp -f "$NOTES_HTML" "$TMP_DIR/${ZIP_BASE}.html"

DOWNLOAD_URL_PREFIX=${SPARKLE_DOWNLOAD_URL_PREFIX:-"https://github.com/seanhogg/builderforce/releases/download/v${VERSION}/"}

SPARKLE_TOOLS="$REPO_ROOT/apps/macos/.build/artifacts/sparkle/Sparkle/bin"
if [[ ! -x "$SPARKLE_TOOLS/generate_appcast" || ! -x "$SPARKLE_TOOLS/sign_update" ]]; then
  echo "Sparkle tools are missing. Resolve the macOS package with SwiftPM." >&2
  exit 1
fi

"$SPARKLE_TOOLS/generate_appcast" \
  --ed-key-file "$PRIVATE_KEY_FILE" \
  --download-url-prefix "$DOWNLOAD_URL_PREFIX" \
  --embed-release-notes \
  --link "$FEED_URL" \
  "$TMP_DIR"

APPCAST="$TMP_DIR/appcast.xml"
BUNDLE_IDENTIFIER_XPATH='boolean(/rss/channel/*[local-name()="bundleIdentifier" and namespace-uri()="http://www.andymatuschak.org/xml-namespaces/sparkle" and normalize-space(.) != ""])'
if [[ "$(/usr/bin/xmllint --nonet --xpath "$BUNDLE_IDENTIFIER_XPATH" "$APPCAST")" != "true" ]]; then
  echo "The generated appcast must contain a Sparkle bundle identifier in its channel." >&2
  exit 1
fi
# sign_update can echo malformed private key contents in its diagnostics.
if ! "$SPARKLE_TOOLS/sign_update" --ed-key-file "$PRIVATE_KEY_FILE" --verify "$APPCAST" >/dev/null 2>&1; then
  echo "Appcast signature verification failed. Check the Sparkle signing key and regenerate the feed." >&2
  exit 1
fi

cp -f "$APPCAST" "$ROOT/appcast.xml"

echo "Appcast generated (appcast.xml). Upload alongside $ZIP at $FEED_URL"
