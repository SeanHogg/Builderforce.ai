/**
 * Copies the native `bfi` engine addons `@seanhogg/bfi-node` vendors (`packages/bfi-node`) into
 * a host's build output under their tagged names (`bfi_node.<platform>-<arch>.node`), plus the
 * package's JS face. The ONE copy step for the editor's `out/` and the agent runtime's
 * `dist/bfi-node/`: each is format-checked against its tag first, so a mislabelled binary
 * fails the build instead of reaching Windows' loader (a modal "Bad Image" dialog no
 * try/catch can intercept).
 *
 * `target` (`BFI_NATIVE_TARGET`, set by `vsce-platform.mjs`) keeps only the addon of that exact
 * tag; unset, every platform's addon is copied.
 *
 * Which platforms HAVE an addon is `SOURCE.json`'s `platforms`, the vendoring record. A target it does
 * not list (`alpine-x64`, `win32-arm64`) has none to ship and runs the wasm; one it lists whose file is
 * not there is a broken checkout ({@link missingBfiAddons}).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { addonFileName, addonTagOf, assertAddonFile } from './nativeAddonFormat.mjs';

const tagOf = (name) => {
  const tag = addonTagOf(name);
  return tag && `${tag.platform}-${tag.arch}`;
};

/**
 * The addon files `SOURCE.json` says `from` holds for `target` (default: every platform) and it does not.
 *
 * @param {{ from: string; target?: string }} options
 * @returns {string[]}
 */
export function missingBfiAddons({ from, target }) {
  const { platforms = {} } = JSON.parse(readFileSync(join(from, 'SOURCE.json'), 'utf8'));
  return Object.keys(platforms)
    .filter((tag) => !target || tag === target)
    .map((tag) => addonFileName(...tag.split('-')))
    .filter((name) => !existsSync(join(from, name)));
}

/**
 * @param {object} options
 * @param {string} options.from  The vendored package directory (`packages/bfi-node`).
 * @param {boolean} [options.packaging]  The output is shipped: an addon that should be there and is not
 *   fails the copy. Otherwise (a developer's build) it is only warned about.
 * @param {string} options.to   The output directory (created when missing).
 * @param {string} [options.target]  A `<platform>-<arch>` tag to keep; default every addon.
 * @param {boolean} [options.withFace]  Also copy `index.js` (the loader) beside the addons.
 * @returns {string[]} The addon file names copied.
 */
export function copyBfiAddons({ from, to, target, withFace = false, packaging }) {
  const missing = packaging === undefined ? [] : missingBfiAddons({ from, target });
  if (missing.length) {
    const problem = `${from} lacks ${missing.join(', ')}, which its SOURCE.json lists: the package would run the slower wasm engine. Restore it from git, or run scripts/vendor-bfi-node.mjs --run <id>.`;
    if (packaging) throw new Error(problem);
    console.warn(`[bfi-node] ${problem}`);
  }
  mkdirSync(to, { recursive: true });
  const addons = readdirSync(from).filter((name) => tagOf(name) && (!target || tagOf(name) === target));
  const keep = new Set(addons);
  // Matters for builds that don't empty the output: a no-longer-shipped addon would linger.
  for (const stale of readdirSync(to)) {
    if (stale === 'bfi_node.node' || (tagOf(stale) && !keep.has(stale))) rmSync(join(to, stale), { force: true });
  }
  for (const name of addons) {
    assertAddonFile(join(from, name));
    copyFileSync(join(from, name), join(to, name));
  }
  if (withFace) copyFileSync(join(from, 'index.js'), join(to, 'index.js'));
  return addons;
}
