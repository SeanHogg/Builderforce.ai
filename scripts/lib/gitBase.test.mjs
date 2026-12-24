/** verifiedBase: `--base` is checked as a commit before git diff / ls-tree see it. `node --test scripts/lib/gitBase.test.mjs`. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifiedBase } from './gitBase.mjs';

const SHA = 'a'.repeat(40);

test('regression: a base is resolved behind --end-of-options to its commit sha', () => {
  const calls = [];
  const git = (args) => { calls.push(args); return `${SHA}\n`; };
  assert.equal(verifiedBase('origin/main', git), SHA);
  assert.deepEqual(calls, [['rev-parse', '--verify', '--quiet', '--end-of-options', 'origin/main^{commit}']]);
});

test('regression: a base that looks like an option is refused without calling git', () => {
  const git = () => { throw new Error('git must not be called'); };
  for (const base of ['--output=x', '-p', '--']) assert.throws(() => verifiedBase(base, git), /never starts with "-"/);
  assert.throws(() => verifiedBase('', git), /empty/);
});

test('regression: a base that is not a commit is an error naming it', () => {
  const git = () => { throw new Error('Command failed: git rev-parse'); };
  assert.throws(() => verifiedBase('no-such-branch', git), /--base no-such-branch: not a commit in this repository/);
});

test('regression: anything but a full sha from rev-parse is refused', () => {
  assert.throws(() => verifiedBase('HEAD', () => 'garbage\n'), /did not return a commit sha/);
  assert.equal(verifiedBase('HEAD', () => 'b'.repeat(64)), 'b'.repeat(64));
});
