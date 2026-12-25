/**
 * The licence comment at the top of every `<script>` file this package builds (the CDN files and the
 * `.global.js` snippets). Those are copied without the LICENSE beside them, so the copyright notice
 * travels inside. tsup.config.ts prepends it as esbuild's `banner`, which minification leaves alone;
 * check-cdn-layout.mjs fails a build whose files lost it.
 *
 * The bundles that contain third-party code also name THIRD_PARTY_NOTICES, which is served beside them.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { foldLineEndings, textSha256 } from '../../../scripts/lib/textHash.mjs';

export const LICENSE_BANNER =
  '/*! @seanhogg/builderforce-insights | MIT License | Copyright (c) 2026 Sean Hogg | https://github.com/SeanHogg/Builderforce.ai/blob/main/LICENSE */';

/**
 * sha256 of THIRD_PARTY_NOTICES. The upstream licences are pinned: a changed line fails the build. After an rrweb
 * upgrade, take the texts from the versions it bundles, look for code copied into its own sources, and set the new hash.
 */
export const NOTICES_SHA256 = '6ee40cd3a05bf590ecf69eda4164d47b8aeb4fc0f35e649efddb4fabe9ed91ab';

/** Its path on the CDN. The hash is in the name, so a pinned older recorder keeps naming the notices it shipped with. */
export const NOTICES_KEY = `replay/r/THIRD_PARTY_NOTICES.${NOTICES_SHA256.slice(0, 12)}.txt`;

/** The bundles (tsup entry names) that contain third-party code. third-party-plugin.mjs holds this to esbuild's metafile. */
export const THIRD_PARTY_BUNDLES = ['recorder', 'player'];

export const THIRD_PARTY_BANNER = `${LICENSE_BANNER}
/*! Contains rrweb and other third-party code. Licences: https://cdn.builderforce.ai/${NOTICES_KEY} or THIRD_PARTY_NOTICES in the npm package */`;

/** The notices as committed in the package at `root`, with LF line endings. */
export function readNotices(root) {
  return foldLineEndings(readFileSync(path.join(root, 'THIRD_PARTY_NOTICES'), 'utf8'));
}

/** What is wrong with a copy of the notices, `null` when it is the pinned text. */
export function noticesProblem(text) {
  return textSha256(text) === NOTICES_SHA256 ? null : 'THIRD_PARTY_NOTICES is not the pinned text: an upstream licence line was changed or removed';
}
