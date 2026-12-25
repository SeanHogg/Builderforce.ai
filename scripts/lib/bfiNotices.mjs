/**
 * The notices every shipped copy of the vendored `bfi` engine carries (the wasm in `packages/bfi-web`, the native
 * addons in `packages/bfi-node`): our MIT licence, and the notices of the MIT projects its kernels are ported from
 * (ggml, llama.cpp, ik_llama.cpp). Each licence requires them in every copy. The ONE copy step for the .vsix
 * (`out/bfi/`), the Chrome zip (`bfi/`), the agent runtime (`dist/bfi-node/`) and the web app (`/bfi-threads/`).
 */
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

export const BFI_NOTICES = ['LICENSE', 'THIRD_PARTY_NOTICES'];

/**
 * Copies both files, creating `to`. Throws when one is missing: a build must not ship the engine without them.
 *
 * @param {object} options
 * @param {string} options.from  The vendored package directory (`packages/bfi-web` or `packages/bfi-node`).
 * @param {string} options.to    The output directory (created when missing).
 */
export function copyBfiNotices({ from, to }) {
  mkdirSync(to, { recursive: true });
  for (const name of BFI_NOTICES) copyFileSync(join(from, name), join(to, name));
}
