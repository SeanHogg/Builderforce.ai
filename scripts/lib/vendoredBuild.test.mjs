/** Vendoring one CI run with its licence notices, and the `--check` of what was vendored. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NOTICES } from './bfiNotices.mjs';
import { artifactKeys, BEFORE_STD_NOTICES, isExcepted, mixedBuildProblems, noticeProblems, requireStamp, runNotices, splitStd, STD_BEGIN, STD_END, vendorNotices, withCiRun } from './vendoredBuild.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const COMMIT = 'a'.repeat(40);
/** A notices file as a build makes it: the committed text, then the marked section of its toolchain. */
const built = (section, rest = 'ggml\ncrates\n') => `${rest}\n\n${STD_BEGIN}\n${section}\n${STD_END}\n`;

function withDir(use) {
  const dir = mkdtempSync(join(tmpdir(), 'vendored-build-'));
  try {
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Writes `artifacts` ({name: notices text}) into `dir` as `gh run download` does. */
function download(dir, artifacts) {
  for (const [name, text] of Object.entries(artifacts)) {
    mkdirSync(join(dir, name), { recursive: true });
    writeFileSync(join(dir, name, NOTICES), text);
  }
}

/** A `gh` whose run `7` is a successful `bfi-node` run at COMMIT, with `artifacts`. */
const fakeGh = (artifacts, view = {}) => (args) => {
  if (args[1] === 'view') return JSON.stringify({ workflowName: 'bfi-node', conclusion: 'success', headSha: COMMIT, ...view });
  download(args[args.indexOf('-D') + 1], artifacts);
  return '';
};
const RUN = { id: '7', workflow: 'bfi-node', artifacts: ['bfi-node-*', 'notices-*'] };

/** A package vendored from `notices`, with its record and a sibling checkout that holds `committed`. */
function withVendored({ notices = { [NOTICES]: built('std') }, committed = 'ggml\ncrates\n' }, use) {
  withDir((vendorDir) => {
    const record = { run: 7, commit: COMMIT, ...vendorNotices({ vendorDir, license: 'MIT\n', notices }) };
    const source = { committed: (name) => (committed === null ? null : name === 'LICENSE' ? 'MIT\n' : committed) };
    const check = (over = {}) => noticeProblems({ name: 'p', vendorDir, record: { ...record, ...over }, source }, {}).join('\n');
    use({ vendorDir, record, source, check });
  });
}

test('withCiRun: one download of every artifact, from the run that was asked for; the folder is removed', () => {
  const calls = [];
  const gh = (args) => (calls.push(args), fakeGh({ 'notices-linux-x64': 'x' })(args));
  const seen = withCiRun(RUN, ({ dir, run, commit }) => ({ dir, run, commit, keys: artifactKeys(dir, 'notices-') }), gh);
  assert.deepEqual([seen.run, seen.commit, seen.keys], [7, COMMIT, ['linux-x64']]);
  assert.equal(existsSync(seen.dir), false);
  assert.deepEqual(calls.map((args) => args.slice(0, 3)), [['run', 'view', '7'], ['run', 'download', '7']]);
});

test('regression: a wrong run stops the vendoring before anything is downloaded', () => {
  // regression: binaries and notices were copied from whatever a local folder held.
  const use = () => assert.fail('used');
  const gh = (view) => (args) => (args[1] === 'download' ? assert.fail('downloaded') : fakeGh({}, view)(args));
  assert.throws(() => withCiRun(RUN, use, gh({ workflowName: 'bfi-web' })), /run 7 is a run of bfi-web, not of bfi-node/);
  assert.throws(() => withCiRun(RUN, use, gh({ conclusion: 'failure' })), /did not succeed \(failure\)/);
  assert.throws(() => withCiRun(RUN, use, gh({ conclusion: '' })), /not finished/);
  for (const id of [undefined, '', '--check', '7; rm']) assert.throws(() => withCiRun({ ...RUN, id }, use, gh({})), /--run needs the id/);
});

test('regression: a missing notices artifact is an error, never the repository file', () => {
  withDir((dir) => {
    download(dir, { 'notices-linux-x64': built('std') });
    assert.throws(() => runNotices(dir, ['linux-x64', 'win32-x64']), /no notices-win32-x64 artifact/);
  });
});

test('regression: platforms with different notices each keep their own; identical ones are one file', () => {
  withDir((dir) => {
    download(dir, { 'notices-a': built('1.95'), 'notices-b': built('1.95').replaceAll('\n', '\r\n'), 'notices-c': built('1.96'), 'notices-d': built('1.95', 'other\n') });
    assert.deepEqual(runNotices(dir, ['a', 'b']), { [NOTICES]: built('1.95') });
    assert.deepEqual(runNotices(dir, ['a', 'c']), { [`${NOTICES}.a`]: built('1.95'), [`${NOTICES}.c`]: built('1.96') });
    assert.throws(() => runNotices(dir, ['a', 'd']), /notices-a and notices-d differ outside the standard library section/);
  });
});

test('regression: an addon from another commit than index.js is refused, and a mixed record fails --check', () => {
  // regression: a re-vendor on one machine replaced index.js and one addon, and kept the addons of an older build.
  const run = { run: 7, commit: COMMIT };
  requireStamp('x.node', { commit: COMMIT, dirty: false }, run);
  assert.throws(() => requireStamp('x.node', { commit: 'b', dirty: false }, run), /x\.node was built from b, but run 7 is of a+: index\.js and every addon must come from one build/);
  assert.throws(() => requireStamp('x.node', { commit: COMMIT, dirty: true }, run), /\(dirty\)/);
  assert.deepEqual(mixedBuildProblems({ ...run, platforms: { x: { ...run }, y: { ...run } } }), []);
  const mixed = mixedBuildProblems({ ...run, platforms: { x: { ...run }, y: { ...run, run: 6 }, z: { ...run, commit: 'b' } } });
  assert.deepEqual(mixed.map((problem) => problem.slice(0, 11)), ['the y addon', 'the z addon']);
});

const BAD_MARKERS = {
  'no markers': 'ggml\n',
  'no end': `ggml\n${STD_BEGIN}\nstd\n`,
  'no begin': `ggml\nstd\n${STD_END}\n`,
  repeated: built('std') + built('std'),
  'wrong order': `${STD_END}\nstd\n${STD_BEGIN}\n`,
};

test('regression: missing, repeated and unclosed markers are errors, not "no section"', () => {
  for (const [name, text] of Object.entries(BAD_MARKERS)) {
    assert.throws(() => splitStd(text), /needs one begin and one end marker/, name);
    withDir((dir) => {
      download(dir, { 'notices-web': text });
      assert.throws(() => runNotices(dir, ['web']), /notices-web: needs one begin/, name);
    });
    withVendored({}, ({ vendorDir, check }) => {
      writeFileSync(join(vendorDir, NOTICES), text);
      assert.match(check(), /THIRD_PARTY_NOTICES: needs one begin/, name);
    });
  }
  assert.deepEqual(splitStd(built('std')), { rest: 'ggml\ncrates', section: `${STD_BEGIN}\nstd\n${STD_END}` });
});

test('regression: an unchanged file is not reported as stale because of its standard library section', () => {
  // regression: the whole file was compared with the committed one, which never has the section.
  withVendored({}, ({ check, vendorDir }) => {
    assert.equal(check(), '');
    writeFileSync(join(vendorDir, NOTICES), built('std').replaceAll('\n', '\r\n'));
    assert.equal(check(), '', 'line endings are not a change');
  });
  withVendored({ committed: null }, ({ check }) => assert.equal(check(), '', 'no sibling checkout: nothing to compare with'));
});

test('regression: notices that are not the sibling checkout\'s are said to differ, not to be older', () => {
  // regression: the message was "builderforce-inference has a newer one", also when that checkout was the older of the two.
  withVendored({ committed: 'ggml\nother crates\n' }, ({ check }) => {
    assert.match(check(), /^THIRD_PARTY_NOTICES: differs from the one in builderforce-inference/);
    assert.doesNotMatch(check(), /newer one/);
  });
});

test('regression: a changed standard library section fails, also when its file hash was updated', () => {
  withVendored({}, ({ vendorDir, record, check }) => {
    writeFileSync(join(vendorDir, NOTICES), built('edited'));
    const edited = vendorNotices({ vendorDir, license: 'MIT\n', notices: { [NOTICES]: built('edited') } });
    assert.match(check(), /THIRD_PARTY_NOTICES: sha256/);
    assert.match(check({ notices: edited.notices, stdNotices: record.stdNotices }), /section is not the one of the recorded run/);
  });
});

test('--check: an edited or missing file, an unrecorded one and a record without its run', () => {
  withVendored({}, ({ vendorDir, check }) => {
    assert.match(check({ run: undefined }), /SOURCE\.json records no CI run/);
    writeFileSync(join(vendorDir, `${NOTICES}.linux-x64`), built('std'));
    assert.match(check(), /THIRD_PARTY_NOTICES\.linux-x64: not recorded/);
    writeFileSync(join(vendorDir, 'LICENSE'), 'edited');
    assert.match(check(), /LICENSE: sha256/);
    rmSync(join(vendorDir, NOTICES));
    assert.match(check(), /THIRD_PARTY_NOTICES: missing/);
  });
});

test('vendorNotices: replaces the files of an earlier vendoring, with LF endings; no licence text stops it', () => {
  withDir((vendorDir) => {
    vendorNotices({ vendorDir, license: 'MIT\r\n', notices: { [`${NOTICES}.a`]: built('1'), [`${NOTICES}.b`]: built('2') } });
    assert.equal(readFileSync(join(vendorDir, 'LICENSE'), 'utf8'), 'MIT\n');
    const { notices } = vendorNotices({ vendorDir, license: 'MIT\n', notices: { [NOTICES]: built('1') } });
    assert.deepEqual(Object.keys(notices), ['LICENSE', NOTICES]);
    assert.equal(existsSync(join(vendorDir, `${NOTICES}.a`)), false);
    assert.throws(() => vendorNotices({ vendorDir, license: null, notices: {} }), /does not have the run's commit/);
  });
});

/** The committed SOURCE.json of a vendored package. */
const recordOf = (name) => JSON.parse(readFileSync(join(repoRoot, 'packages', name, 'SOURCE.json'), 'utf8'));

test('regression: OWN-G037, the exception for the builds before the section ends with the next vendoring', () => {
  // Fails when a package was vendored again and its entry in BEFORE_STD_NOTICES is still there: delete the entry.
  for (const [name, entry] of Object.entries(BEFORE_STD_NOTICES)) {
    assert.ok(isExcepted(recordOf(name), entry), `packages/${name} is no longer the excepted build: delete ${name} from BEFORE_STD_NOTICES`);
  }
});

const OLD = { notices: 'n', builds: { x: { run: 5, sha256: 'x5' }, y: { run: null, sha256: 'y0' } } };
const oldRecord = (over = {}) => ({ notices: { [NOTICES]: 'n' }, platforms: { x: { run: 5, sha256: 'x5' }, y: { sha256: 'y0' } }, ...over });

test('regression: the exception covers one exact build, by run, hash and notices, never "no section"', () => {
  assert.equal(isExcepted(oldRecord(), OLD), true);
  const others = {
    'another run': oldRecord({ platforms: { x: { run: 6, sha256: 'x5' }, y: { sha256: 'y0' } } }),
    'another binary': oldRecord({ platforms: { x: { run: 5, sha256: 'x5' }, y: { sha256: 'y1' } } }),
    'one more binary': oldRecord({ platforms: { ...oldRecord().platforms, z: { sha256: 'z' } } }),
    'other notices': oldRecord({ notices: { [NOTICES]: 'm' } }),
    'a vendored run': oldRecord({ run: 5 }),
  };
  for (const [name, record] of Object.entries(others)) assert.equal(isExcepted(record, OLD), false, name);
  assert.equal(isExcepted(oldRecord(), undefined), false);
});

test('regression: --check fails while an exception outlives its build', () => {
  withVendored({}, ({ vendorDir, record, source }) => {
    const problems = noticeProblems({ name: 'p', vendorDir, record, source }, { p: OLD });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /delete its p entry .*OWN-G037/);
  });
});
