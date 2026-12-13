/** `isDistCurrent` / `checkVerdict` (plain node:test): a stale dist fails `--check`, a fresh one passes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isTestSourceName, walkFiles } from './hashTree.mjs';
import { checkVerdict, isBuildInputName, isDistCurrent } from './linkedBuildStamp.mjs';

test('isTestSourceName matches test/spec/test-util names of every js/ts flavour only', () => {
  for (const name of ['a.test.ts', 'a.spec.tsx', 'a.test-util.mjs', 'a.test.cjs', 'a.spec.jsx']) assert.equal(isTestSourceName(name), true, name);
  for (const name of ['a.ts', 'testing.ts', 'a.test.json', 'a.config.ts', 'contest.tsx']) assert.equal(isTestSourceName(name), false, name);
});

test('regression: a test file under src is not a build input, so editing it leaves the digest inputs unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linked-inputs-'));
  try {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'index.ts'), 'x');
    writeFileSync(join(dir, 'src', 'index.test.ts'), 'y');
    const names = [...walkFiles(join(dir, 'src'), { accept: isBuildInputName })].map((file) => file.split(/[\\/]/).pop());
    assert.deepEqual(names, ['index.ts']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression: a dist whose stamp equals the input digest and whose outputs exist is current', () => {
  assert.equal(isDistCurrent({ complete: true, stamp: 'abc\n', digest: 'abc' }), true);
});

test('regression: a changed digest, a missing stamp or a missing output makes the dist stale', () => {
  assert.equal(isDistCurrent({ complete: true, stamp: 'old\n', digest: 'new' }), false);
  assert.equal(isDistCurrent({ complete: true, stamp: undefined, digest: 'new' }), false);
  assert.equal(isDistCurrent({ complete: false, stamp: 'abc', digest: 'abc' }), false);
});

test('regression: --check fails on stale packages, naming them and the command that fixes it', () => {
  const verdict = checkVerdict(['@seanhogg/builderforce-brain-embedded', '@builderforce/agent-run'], 'node scripts/ensure-linked-builds.mjs clients/vscode');
  assert.equal(verdict.ok, false);
  assert.match(verdict.message, /@seanhogg\/builderforce-brain-embedded, @builderforce\/agent-run/);
  assert.match(verdict.message, /run node scripts\/ensure-linked-builds\.mjs clients\/vscode/);
});

test('--check passes when nothing is stale', () => {
  assert.equal(checkVerdict([], 'x').ok, true);
});
