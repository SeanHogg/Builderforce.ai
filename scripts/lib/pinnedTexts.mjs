/**
 * Licence texts that must stay word for word: the notices we ship and the upstream licences of the third-party trees in
 * this repo. Each is pinned by hash, as the root LICENSE is, so removing an upstream line fails the licence guard even
 * when every copy changes with it. A deliberate change sets the new hash here.
 */
import { textSha256 } from './textHash.mjs';

/**
 * The notice of what is ported from OpenClaw and of the canvas bundle: `agent-runtime/THIRD_PARTY_NOTICES`. The agent
 * runtime's extensions carry it too; `licenseFiles.mjs` compares those.
 */
export const RUNTIME_NOTICES_SHA256 = '423f082d0e2c81ecd2bb57db52e800e8a1f6a3c809389237c5dc0a5e7adf51db';

/** Repo-relative path → sha256 of the text with LF line endings. */
export const PINNED_TEXTS = {
  'THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  'agent-runtime/THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  // Its dist bundles packages/agent-run, whose compaction reserve is ported.
  'packages/brain-embedded/THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  // Its dist bundles packages/agent-loop, whose reasoning-tag parser is ported.
  'packages/brain-ui/THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  'apps/THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  // iOS, Android and macOS all bundle this directory.
  'apps/shared/BuilderforceKit/Sources/BuilderforceKit/Resources/THIRD_PARTY_NOTICES.txt': RUNTIME_NOTICES_SHA256,
  'docs-site/THIRD_PARTY_NOTICES': RUNTIME_NOTICES_SHA256,
  // Served as /docs/THIRD_PARTY_NOTICES.txt.
  'docs-site/public/THIRD_PARTY_NOTICES.txt': RUNTIME_NOTICES_SHA256,
  // Served as /THIRD_PARTY_NOTICES.txt: the web app's browser code contains agent-loop's reasoning-tag parser.
  'frontend/public/THIRD_PARTY_NOTICES.txt': RUNTIME_NOTICES_SHA256,
  'agent-runtime/vendor/a2ui/LICENSE': 'f9946796a8a5bd5981565142fa42e3b0cc36aef6f80e86beaf5905b3c0fef1b5',
  'agent-runtime/Swabble/LICENSE': '62316704df7426e5a79d2827ff8aca36e9abb3a73b8e68557030749ebefec667',
};

/**
 * @param {object} options
 * @param {(file: string) => string | null} options.read  A file's text, `null` when it does not exist.
 * @param {Record<string, string>} [options.pinned]
 * @returns {string[]}
 */
export function pinnedTextProblems({ read, pinned = PINNED_TEXTS }) {
  return Object.entries(pinned).flatMap(([file, expected]) => {
    const text = read(file);
    if (text === null) return [`${file} is missing`];
    return textSha256(text) === expected ? [] : [`${file} is not the pinned text (scripts/lib/pinnedTexts.mjs)`];
  });
}
