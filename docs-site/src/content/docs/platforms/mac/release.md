---
summary: "BuilderForce Agents macOS release checklist (Sparkle feed, packaging, signing)"
read_when:
  - Cutting or validating a BuilderForce Agents macOS release
  - Updating the Sparkle appcast or feed assets
title: "macOS Release"
---

# BuilderForce Agents macOS release (Sparkle)

This app now ships Sparkle auto-updates. Release builds must be Developer ID–signed, zipped, and published with a signed appcast entry.

## Prereqs

- Developer ID Application cert installed (example: `Developer ID Application: <Developer Name> (<TEAMID>)`).
- Sparkle private key path set in the environment as `SPARKLE_PRIVATE_KEY_FILE` (path to your Sparkle ed25519 private key; public key baked into Info.plist). If it is missing, check `~/.profile`.
- Notary credentials (keychain profile or API key) for `xcrun notarytool` if you want Gatekeeper-safe DMG/zip distribution.
  - We use a Keychain profile named `builderforce-notary`, created from App Store Connect API key env vars in your shell profile:
    - `APP_STORE_CONNECT_API_KEY_P8`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`
    - `echo "$APP_STORE_CONNECT_API_KEY_P8" | sed 's/\\n/\n/g' > /tmp/builderforce-notary.p8`
    - `xcrun notarytool store-credentials "builderforce-notary" --key /tmp/builderforce-notary.p8 --key-id "$APP_STORE_CONNECT_KEY_ID" --issuer "$APP_STORE_CONNECT_ISSUER_ID"`
- `pnpm` deps installed (at the repo root: `pnpm install --filter "{./agent-runtime/**}..." --config.node-linker=hoisted`).
- Sparkle tools are fetched automatically via SwiftPM at `apps/macos/.build/artifacts/sparkle/Sparkle/bin/` (`sign_update`, `generate_appcast`, etc.).

## Build & package

Notes:

- `APP_BUILD` maps to `CFBundleVersion`/`sparkle:version`; keep it numeric + monotonic (no `-beta`), or Sparkle compares it as equal.
- Defaults to the current architecture (`$(uname -m)`). For release/universal builds, set `BUILD_ARCHS="arm64 x86_64"` (or `BUILD_ARCHS=all`).
- Use `agent-runtime/scripts/package-mac-dist.sh` for release artifacts (zip + DMG + notarization). Use `agent-runtime/scripts/package-mac-app.sh` for local/dev packaging.

```bash
# From repo root; set release IDs so Sparkle feed is enabled.
# APP_BUILD must be numeric + monotonic for Sparkle compare.
BUNDLE_ID=ai.builderforce.mac \
APP_VERSION=2026.2.20 \
APP_BUILD="$(git rev-list --count HEAD)" \
BUILD_CONFIG=release \
SIGN_IDENTITY="Developer ID Application: <Developer Name> (<TEAMID>)" \
agent-runtime/scripts/package-mac-app.sh

# Zip for distribution (includes resource forks for Sparkle delta support)
ditto -c -k --sequesterRsrc --keepParent agent-runtime/dist/Builderforce.app agent-runtime/dist/Builderforce-2026.2.20.zip

# Optional: also build a styled DMG for humans (drag to /Applications)
agent-runtime/scripts/create-dmg.sh agent-runtime/dist/Builderforce.app agent-runtime/dist/Builderforce-2026.2.20.dmg

# Recommended: build + notarize/staple zip + DMG
# First, create a keychain profile once:
#   xcrun notarytool store-credentials "builderforce-notary" \
#     --apple-id "<apple-id>" --team-id "<team-id>" --password "<app-specific-password>"
NOTARIZE=1 NOTARYTOOL_PROFILE=builderforce-notary \
BUNDLE_ID=ai.builderforce.mac \
APP_VERSION=2026.2.20 \
APP_BUILD="$(git rev-list --count HEAD)" \
BUILD_CONFIG=release \
SIGN_IDENTITY="Developer ID Application: <Developer Name> (<TEAMID>)" \
agent-runtime/scripts/package-mac-dist.sh

# Optional: ship dSYM alongside the release
ditto -c -k --keepParent apps/macos/.build/release/Builderforce.app.dSYM agent-runtime/dist/Builderforce-2026.2.20.dSYM.zip
```

## Appcast entry

Use the release note generator so Sparkle renders formatted HTML notes:

```bash
swift package --package-path apps/macos resolve
SPARKLE_PRIVATE_KEY_FILE=/path/to/ed25519-private-key agent-runtime/scripts/make_appcast.sh agent-runtime/dist/Builderforce-2026.2.20.zip https://raw.githubusercontent.com/SeanHogg/Builderforce.ai/main/agent-runtime/appcast.xml
```

Generates HTML release notes from `agent-runtime/CHANGELOG.md` (via `agent-runtime/scripts/changelog-to-html.sh`) and embeds them in the appcast entry.
The generator verifies the appcast signature and requires a Sparkle bundle identifier in the channel before replacing `agent-runtime/appcast.xml`.

## Publish & verify

- Upload `Builderforce-2026.2.20.zip` (and `Builderforce-2026.2.20.dSYM.zip`) to the GitHub release for tag `v2026.2.20`.
- Ensure the raw appcast URL matches the baked feed: `https://raw.githubusercontent.com/SeanHogg/Builderforce.ai/main/agent-runtime/appcast.xml`.
- Before distributing the enforcing build, publish the signed feed and test the feed served by the configured HTTPS URL with the packaged app. The channel bundle identifier must match the packaged app, and the feed signature must validate with its embedded Sparkle public key.
- Sanity checks:
  - `curl -I https://raw.githubusercontent.com/SeanHogg/Builderforce.ai/main/agent-runtime/appcast.xml` returns 200.
  - `curl -I <enclosure url>` returns 200 after assets upload.
  - On a previous public build, run “Check for Updates…” from the About tab and verify Sparkle installs the new build cleanly.

Definition of done: signed app + appcast are published, update flow works from an older installed version, and release assets are attached to the GitHub release.
