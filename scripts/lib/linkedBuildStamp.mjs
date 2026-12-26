/**
 * The two decisions `scripts/ensure-linked-builds.mjs` makes about a linked package's `dist/`, pure so the build path and the
 * `--check` path (a test run that must not build) share ONE comparison and a test can drive both.
 */

import { isTestSourceName } from './hashTree.mjs';

/** Whether a `src/` file is a build input: test files never reach a dist, so editing one must not stale it. */
export function isBuildInputName(name) {
  return !isTestSourceName(name);
}

/**
 * Whether a package's dist matches the inputs it was built from: every shipped file exists AND the `.build-inputs` stamp it was
 * built with equals the current input digest. `stamp` is the stamp file's text, or undefined when there is none.
 */
export function isDistCurrent({ complete, stamp, digest }) {
  return complete === true && typeof stamp === 'string' && stamp.trim() === digest;
}

/**
 * The verdict of `--check` for the packages found stale: `ok`, and (when not) the message that names them and the fix.
 * `building`: which of them a process is building at this moment.
 */
export function checkVerdict(staleNames, fixCommand, building = []) {
  if (!staleNames.length) return { ok: true, message: '[ensure-linked-builds] every linked dist is current.' };
  const busy = building.map(({ name, pid }) => `; ${name} is being built now by process ${pid}`).join('');
  return {
    ok: false,
    message: `[ensure-linked-builds] stale linked dist: ${staleNames.join(', ')} - run ${fixCommand}${busy}`,
  };
}
