/** The LICENSE-file rule, pinned. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { licenseFileProblems, licenseTextProblems } from './licenseFiles.mjs';

const LICENSE = readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8');

/** Checks an in-memory tree of `{ path: text }`. */
function check(tree) {
  return licenseFileProblems({ files: Object.keys(tree), read: (file) => tree[file] ?? null });
}

test('the standard text passes, with either holder form and either line ending', () => {
  const lf = LICENSE.replaceAll('\r\n', '\n');
  assert.deepEqual(licenseTextProblems(lf), []);
  assert.deepEqual(licenseTextProblems(lf.replaceAll('\n', '\r\n')), []);
  assert.deepEqual(licenseTextProblems(lf.replace('Sean Hogg', 'Sean Hogg / BuilderForce')), []);
});

test('a missing file, another holder and a missing condition are each reported', () => {
  assert.deepEqual(licenseTextProblems(null), ['LICENSE is missing']);
  assert.match(licenseTextProblems(LICENSE.replace('Sean Hogg', 'Someone Else')).join(), /Copyright/);
  assert.match(licenseTextProblems(LICENSE.replace('shall be included', 'may be included')).join(), /permission notice/);
});

test('regression: a package that declares MIT without a LICENSE fails', () => {
  // regression: agent-runtime named LICENSE in `files` but had none, so npm packed it without one.
  const { checked, problems } = check({
    LICENSE,
    'packages/a/package.json': '{"license":"MIT"}',
    'packages/b/package.json': '{"license":"MIT"}',
    'packages/b/LICENSE': LICENSE,
  });
  assert.deepEqual(checked, ['', 'packages/a/', 'packages/b/']);
  assert.deepEqual(problems, ['packages/a/: LICENSE is missing']);
});

test('a package with another or no licence, and a vendored one, is left alone; the repo root never is', () => {
  const { problems } = check({
    'packages/a/package.json': '{"license":"Apache-2.0"}',
    'packages/b/package.json': '{}',
    'packages/c/vendor/x/package.json': '{"license":"MIT"}',
  });
  assert.deepEqual(problems, ['./: LICENSE is missing']);
});
