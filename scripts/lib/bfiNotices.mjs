/**
 * The notices every shipped copy of the vendored `bfi` engine carries (the wasm in `packages/bfi-web`, the native
 * addons in `packages/bfi-node`): our MIT licence, and the notices of what is compiled into it — the MIT projects its
 * kernels are ported from (ggml, llama.cpp, ik_llama.cpp), its crates and the Rust standard library. Each licence
 * requires them in every copy. The ONE copy step for the .vsix (`out/bfi/`, `out/bfi-node/`), the Chrome zip (`bfi/`),
 * the agent runtime (`dist/bfi-node/`) and the web app (`/bfi-threads/`).
 */
import { copyFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const NOTICES = 'THIRD_PARTY_NOTICES';
export const BFI_NOTICES = ['LICENSE', NOTICES];

/** The notices files in `dir`: `THIRD_PARTY_NOTICES`, or one `THIRD_PARTY_NOTICES.<platform>-<arch>` per binary when they differ. */
export const vendoredNotices = (dir) => readdirSync(dir).filter((name) => name === NOTICES || name.startsWith(`${NOTICES}.`)).sort();

/**
 * Copies LICENSE and the notices, creating `to`. Throws when one is missing: a build must not ship the engine without them.
 *
 * @param {object} options
 * @param {string} options.from  The vendored package directory (`packages/bfi-web` or `packages/bfi-node`).
 * @param {string} options.to    The output directory (created when missing).
 * @param {string} [options.target]  The one `<platform>-<arch>` that ships; default the notices of every binary.
 */
export function copyBfiNotices({ from, to, target }) {
  const vendored = vendoredNotices(from);
  const notices = target && !vendored.includes(NOTICES) ? [`${NOTICES}.${target}`] : vendored.length ? vendored : [NOTICES];
  mkdirSync(to, { recursive: true });
  // A build that does not empty its output would keep the files of an earlier vendoring.
  for (const stale of vendoredNotices(to)) rmSync(join(to, stale));
  for (const name of ['LICENSE', ...notices]) copyFileSync(join(from, name), join(to, name));
}
