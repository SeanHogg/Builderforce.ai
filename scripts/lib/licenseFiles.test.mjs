/** The LICENSE-file rule, pinned. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { a2uiLibraries, a2uiNoticeProblems } from './a2uiLibraries.mjs';
import { EXCEPTIONS, licenseFileProblems, licenseTextProblems, noticeFileProblems } from './licenseFiles.mjs';

const LICENSE = readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

/** Checks an in-memory tree of `{ path: text }`. */
function check(tree, options = {}) {
  return licenseFileProblems({ files: Object.keys(tree), read: (file) => tree[file] ?? null, ...options });
}

/** The standard text with one passage changed; fails when the passage is not there to change. */
function altered(from, to) {
  assert.ok(LICENSE.includes(from), `the root LICENSE has no "${from}"`);
  return LICENSE.replace(from, to);
}

test('the root text passes with either line ending', () => {
  assert.deepEqual(licenseTextProblems(LICENSE), []);
  assert.deepEqual(licenseTextProblems(LICENSE.replaceAll('\n', '\r\n')), []);
});

const HOLDER = 'Copyright (c) 2026 Sean Hogg';
for (const [name, text] of [
  // regression: each of these passed when the guard looked only for our name and two sentences of MIT.
  ['the warranty disclaimer removed', () => LICENSE.slice(0, LICENSE.indexOf('THE SOFTWARE IS PROVIDED'))],
  ['a non-commercial restriction', () => altered('without restriction', 'for non-commercial use only')],
  ['an extra condition', () => `${LICENSE}\nAny product using the Software must display our logo.\n`],
  ['a second holder', () => altered(HOLDER, `${HOLDER}\nCopyright (c) 2026 Someone Else`)],
  ['another year', () => altered('2026', '1999')],
  ['a longer holder line', () => altered(HOLDER, `${HOLDER} / BuilderForce`)],
  ['another holder', () => altered('Sean Hogg', 'Someone Else')],
  ['a softened condition', () => altered('shall be included', 'may be included')],
]) {
  test(`regression: a LICENSE with ${name} fails`, () => {
    assert.deepEqual(licenseTextProblems(text()), ['LICENSE is not the standard text of the root LICENSE']);
  });
}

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

for (const manifest of ['{}', '{"license":"mit"}', '{"license":"UNLICENSED"}', '{"license":"Apache-2.0"}', '{"private":"true"}']) {
  test(`regression: a publishable package with ${manifest} fails, for the declaration and the missing file`, () => {
    // regression: the guard skipped every manifest whose licence was not exactly "MIT".
    const { problems } = check({ LICENSE, 'packages/a/package.json': manifest });
    assert.equal(problems.length, 2);
    assert.match(problems[0], /^packages\/a\/package\.json: "license" is /);
    assert.equal(problems[1], 'packages/a/: LICENSE is missing');
  });
}

test('a private package without a licence and a vendored one are left alone; the repo root never is', () => {
  const { problems } = check({
    'packages/a/package.json': '{"private":true}',
    'packages/c/vendor/x/package.json': '{"license":"Apache-2.0"}',
  });
  assert.deepEqual(problems, ['./: LICENSE is missing']);
});

test('an exception skips exactly its manifest, and one that matches nothing is reported', () => {
  const tree = { LICENSE, 'x/package.json': '{"license":"ISC"}' };
  assert.deepEqual(check(tree, { exceptions: { 'x/package.json': 'third-party' } }).problems, []);
  assert.match(check(tree, { exceptions: { 'y/package.json': 'gone' } }).problems.join('\n'), /y\/package\.json: listed in EXCEPTIONS/);
  for (const reason of Object.values(EXCEPTIONS)) assert.ok(reason);
});

test('regression: a package in a ported tree also carries the upstream notices', () => {
  // regression: agent-runtime is ported from OpenClaw and shipped with only our copyright notice.
  const manifest = '{"license":"MIT"}';
  const tree = { LICENSE, 'r/package.json': manifest, 'r/LICENSE': LICENSE, 'r/e/package.json': manifest, 'r/e/LICENSE': LICENSE };
  const run = (extra) => check({ ...tree, ...extra }, { portedTrees: ['r/'] }).problems;
  assert.deepEqual(run({}), ['r/: THIRD_PARTY_NOTICES is missing', 'r/e/: THIRD_PARTY_NOTICES is missing']);
  assert.deepEqual(run({ 'r/THIRD_PARTY_NOTICES': 'n\n', 'r/e/THIRD_PARTY_NOTICES': 'other\n' }), ['r/e/: THIRD_PARTY_NOTICES is not r/THIRD_PARTY_NOTICES']);
  assert.deepEqual(run({ 'r/THIRD_PARTY_NOTICES': 'n\n', 'r/e/THIRD_PARTY_NOTICES': 'n\r\n' }), []);
});

test('regression: a package in a ported tree whose files list omits the notice fails', () => {
  // regression: npm packs a notice only when `files` names it, and the guard looked at the directory alone.
  const run = (files) => check(
    { LICENSE, 'r/THIRD_PARTY_NOTICES': 'n\n', 'r/e/package.json': JSON.stringify({ license: 'MIT', files }), 'r/e/LICENSE': LICENSE, 'r/e/THIRD_PARTY_NOTICES': 'n\n' },
    { portedTrees: ['r/'] },
  ).problems;
  assert.deepEqual(run(['dist']), ['r/e/: "files" does not name THIRD_PARTY_NOTICES']);
  assert.deepEqual(run(['dist', 'THIRD_PARTY_NOTICES']), []);
  assert.deepEqual(run(undefined), []);
});

test('regression: a publishable package without the root NOTICE.md, or that does not ship it, fails', () => {
  // regression: packages shipped the licence but nothing that said how to attribute.
  const NOTICE = '# Attribution\n\nKeep the notice.\n';
  const tree = {
    LICENSE,
    'NOTICE.md': NOTICE,
    'a/package.json': '{"license":"MIT","files":["dist","NOTICE.md"]}',
    'a/LICENSE': LICENSE,
    'a/NOTICE.md': NOTICE.replaceAll('\n', '\r\n'),
    'b/package.json': '{"license":"MIT","private":true}',
    'b/LICENSE': LICENSE,
  };
  const run = (change) => {
    const changed = { ...tree, ...change };
    return noticeFileProblems({ publishable: check(changed).publishable, read: (file) => changed[file] ?? null });
  };
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({ 'NOTICE.md': undefined }), ['./: NOTICE.md is missing']);
  assert.deepEqual(run({ 'a/NOTICE.md': undefined }), ['a/: NOTICE.md is missing']);
  assert.deepEqual(run({ 'a/NOTICE.md': `${NOTICE}One more condition.\n` }), ['a/: NOTICE.md is not the root NOTICE.md']);
  assert.deepEqual(run({ 'a/package.json': '{"license":"MIT","files":["dist"]}' }), ['a/: "files" does not name NOTICE.md']);
});

test('regression: the published agent runtime names the OpenClaw notice in its files', () => {
  const runtime = new URL('../../agent-runtime/', import.meta.url);
  assert.ok(JSON.parse(readFileSync(new URL('package.json', runtime), 'utf8')).files.includes('THIRD_PARTY_NOTICES'));
  assert.match(readFileSync(new URL('THIRD_PARTY_NOTICES', runtime), 'utf8'), /^Copyright \(c\) 2025 Peter Steinberger\r?$/m);
});

test('regression: the agent runtime notice covers every library inside a2ui.bundle.js', () => {
  // regression: the bundle shipped A2UI, Lit and markdown-it without their licences.
  const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  const notices = read('agent-runtime/THIRD_PARTY_NOTICES');
  const bundle = read('agent-runtime/src/canvas-host/a2ui/a2ui.bundle.js');
  const inputs = {
    lockText: read('pnpm-lock.yaml'),
    renderer: JSON.parse(read('agent-runtime/vendor/a2ui/renderers/lit/package.json')),
    bootstrap: read('apps/shared/BuilderforceKit/Tools/CanvasA2UI/bootstrap.js'),
  };
  const libraries = a2uiLibraries(inputs);
  assert.deepEqual(a2uiNoticeProblems(libraries, notices, bundle), []);
  // regression: the libraries were a hand-written list, so a new or updated one failed nothing.
  const updated = { ...inputs, lockText: inputs.lockText.replaceAll('mdurl: 2.1.0', 'mdurl: 2.2.0') };
  assert.deepEqual(a2uiNoticeProblems(a2uiLibraries(updated), notices, bundle), ['mdurl is 2.2.0, the notice says 2.1.0']);
  assert.deepEqual(a2uiNoticeProblems(new Map([...libraries, ['new-lib', ['1.0.0']]]), notices, bundle), ['new-lib 1.0.0 has no notice']);
  assert.equal(a2uiNoticeProblems(libraries, notices, `${bundle}ArgumentParser`).length, 1);
  // signal-utils' object, array, map and set say they are based on tracked-built-ins; no package names it.
  assert.match(bundle, /based of tracked-built-ins'/);
  assert.match(notices, /\ntracked-built-ins \(/);
  for (const line of ['Copyright 2025 Google LLC', 'Copyright 2024 Bloomberg Finance L.P.', 'Apache License', 'BSD 3-Clause License']) {
    assert.ok(notices.includes(line), line);
  }
});
