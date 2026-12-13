/**
 * Vitest globalSetup: the extension's tests import `@seanhogg/builderforce-brain-embedded` (and the other linked packages) from their
 * `dist/`, so a dist built from older source runs old code while every test of the new source looks green. This asks
 * `scripts/ensure-linked-builds.mjs --check` (the same digest the VSIX compile and prepublish presets build from) and THROWS when a
 * linked dist is stale, naming the packages and the command that rebuilds them. It never builds.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const consumer = fileURLToPath(new URL('..', import.meta.url));
const script = fileURLToPath(new URL('../../../scripts/ensure-linked-builds.mjs', import.meta.url));

export default function setup() {
  const result = spawnSync(process.execPath, [script, '--check', consumer], { encoding: 'utf8', cwd: here });
  if (result.error) throw new Error(`could not check the linked builds: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${(result.stderr || result.stdout || '').trim() || 'the linked builds are stale'}\nThe tests would import an old dist; rebuild it first.`);
  }
}
