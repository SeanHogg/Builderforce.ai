/** Vendoring one CI run with its licence notices, and the `--check` of what was vendored. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { NOTICES } from './bfiNotices.mjs';
import { artifactKeys, mixedBuildProblems, noticeProblems, replaceVendored, requireStamp, runNotices, splitStd, STD_BEGIN, STD_END, vendorNotices, withCiRun } from './vendoredBuild.mjs';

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
  if (args[0] === 'api') {
    if (args[1].includes('/jobs?')) return JSON.stringify({ jobs: view.jobs });
    return JSON.stringify({
      name: 'bfi-node', path: '.github/workflows/bfi-node.yml', event: 'push',
      head_repository: { full_name: 'SeanHogg/builderforce-inference' },
      conclusion: 'success', head_sha: COMMIT, head_branch: 'main', ...view,
    });
  }
  download(args[args.indexOf('-D') + 1], artifacts);
  return '';
};
const RUN = { id: '7', workflow: 'bfi-node', artifacts: ['bfi-node-*', 'notices-*-*'] };

/** A package vendored from `notices`, with its record and a sibling checkout that holds `committed`. */
function withVendored({ notices = { [NOTICES]: built('std') }, committed = 'ggml\ncrates\n' }, use) {
  withDir((vendorDir) => {
    const record = { run: 7, commit: COMMIT, ...vendorNotices({ vendorDir, license: 'MIT\n', notices }) };
    const source = { committed: (name) => (committed === null ? null : name === 'LICENSE' ? 'MIT\n' : committed) };
    const check = (over = {}) => noticeProblems({ vendorDir, record: { ...record, ...over }, source }).join('\n');
    use({ vendorDir, record, source, check });
  });
}

test('withCiRun: one download of every artifact, from the run that was asked for; the folder is removed', () => {
  const calls = [];
  const gh = (args) => (calls.push(args), fakeGh({ 'notices-linux-x64': 'x' })(args));
  const seen = withCiRun(RUN, ({ dir, run, commit }) => ({ dir, run, commit, keys: artifactKeys(dir, 'notices-') }), gh);
  assert.deepEqual([seen.run, seen.commit, seen.keys], [7, COMMIT, ['linux-x64']]);
  assert.equal(existsSync(seen.dir), false);
  assert.deepEqual(calls.map((args) => args.slice(0, 3)), [['api', 'repos/SeanHogg/builderforce-inference/actions/runs/7'], ['run', 'download', '7']]);
});

test('regression: an unrelated workflow, fork or PR cannot provide release artifacts', () => {
  for (const [over, reason] of [
    [{ path: '.github/workflows/cli-release.yml' }, /unexpected workflow path/],
    [{ path: '.github/workflows/bfi-web.yml' }, /unexpected workflow path/],
    [{ event: 'pull_request' }, /push or dispatch/],
    [{ head_repository: { full_name: 'fork/builderforce-inference' } }, /push or dispatch/],
    [{ head_sha: 'bad' }, /valid commit/],
  ]) {
    const view = { name: 'Release', path: '.github/workflows/release.yml', ...over };
    const gh = (args) => args[0] === 'api' ? fakeGh({}, view)(args) : assert.fail('downloaded');
    assert.throws(() => withCiRun(RUN, () => assert.fail('used'), gh), reason);
  }
});

test('regression: a wrong run stops the vendoring before anything is downloaded', () => {
  // regression: binaries and notices were copied from whatever a local folder held.
  const use = () => assert.fail('used');
  const gh = (view) => (args) => (args[1] === 'download' ? assert.fail('downloaded') : fakeGh({}, view)(args));
  assert.throws(() => withCiRun(RUN, use, gh({ name: 'bfi-web' })), /run 7 is a run of bfi-web, not of bfi-node/);
  assert.throws(() => withCiRun(RUN, use, gh({ conclusion: 'failure' })), /did not succeed \(failure\)/);
  assert.throws(() => withCiRun(RUN, use, gh({ conclusion: '' })), /not finished/);
  // regression: a successful run of any branch was accepted.
  assert.throws(() => withCiRun(RUN, use, gh({ head_branch: 'bench/x' })), /run 7 built the branch bench\/x: only a run on main can be vendored/);
  for (const id of [undefined, '', '--check', '7; rm']) assert.throws(() => withCiRun({ ...RUN, id }, use, gh({})), /--run needs the id/);
});

/** A `Release` run: the jobs of each package it built, and the skipped call of each one it did not. */
const releaseRun = (...packages) => ({
  name: 'Release', path: '.github/workflows/release.yml', event: 'workflow_dispatch',
  jobs: [{ name: 'detect' }, ...['bfi-node', 'bfi-web'].map((name) => ({ conclusion: 'success', name: packages.includes(name) ? `${name} / build` : name })), { name: 'publish-bfi-node' }],
});

test('regression: a Release run, which publishes to npm, can be vendored under the same checks', () => {
  // regression: only a dispatched build was accepted, so the build npm has could not be vendored.
  const gh = fakeGh({ 'bfi-node-linux-x64': 'x' }, releaseRun('bfi-node'));
  assert.deepEqual(withCiRun(RUN, ({ dir, run, commit }) => [run, commit, artifactKeys(dir, 'bfi-node-')], gh), [7, COMMIT, ['linux-x64']]);
  const refused = (view) => () => withCiRun(RUN, () => assert.fail('used'), fakeGh({}, { ...releaseRun('bfi-node'), ...view }));
  assert.throws(refused({ head_branch: 'bench/x' }), /only a run on main can be vendored/);
  assert.throws(refused({ jobs: [{ name: 'bfi-node / build', conclusion: 'skipped' }] }), /did not build bfi-node/);
  assert.throws(refused({ conclusion: 'failure' }), /did not succeed \(failure\)/);
});

test('regression: in a Release run with both packages, each one gets its own notices only', () => {
  // Every artifact lands in the folder, even when the fake downloader ignores the package filters.
  const gh = fakeGh({ 'bfi-node-linux-x64': 'x', 'bfi-web': 'x', 'notices-linux-x64': built('stable'), 'notices-web': built('stable and nightly') }, releaseRun('bfi-node', 'bfi-web'));
  assert.deepEqual(withCiRun(RUN, ({ dir }) => runNotices(dir, artifactKeys(dir, 'bfi-node-')), gh), { [NOTICES]: built('stable') });
  const web = { id: '7', workflow: 'bfi-web', artifacts: ['bfi-web', 'notices-web'] };
  assert.deepEqual(withCiRun(web, ({ dir }) => runNotices(dir, ['web']), gh), { [NOTICES]: built('stable and nightly') });
});

test('regression: a Release run that did not build the package is refused before anything is downloaded', () => {
  // regression: `gh run download` succeeds when any pattern matches, and bfi-node's `notices-*` matches notices-web.
  const gh = (args) => (args[1] === 'download' ? assert.fail('downloaded') : fakeGh({}, releaseRun('bfi-web'))(args));
  assert.throws(() => withCiRun(RUN, () => assert.fail('used'), gh), /run 7 of Release did not build bfi-node/);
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
    for (const run of [undefined, 0, -1, 1.5, '7', Number.MAX_SAFE_INTEGER + 1]) assert.match(check({ run }), /SOURCE\.json records no CI run/);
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

// Exact fields of the two historical records. A different hash would never have exercised the old bypass.
const OLD_NOTICES = {
  LICENSE: '15a9fcb4b73240d97f28c505842dff8112669d38355e15bf8a2cb0ba98e56fc8',
  [NOTICES]: '2f7771478ea2dd39d126cbadfab785e6e7fc4648ecbd2f5bce53c57b6db35d16',
};
const NODE_RUN_COMMIT = '2b4378558bff0265ce2ca205af8513d70fd26ca0';

const legacyRecords = {
  'bfi-node': {
    commit: '31c465b15065f2d049bc2220493f0dc1711b6dcf',
    files: {
      'index.js': 'c4aafadf908067dccb8da029603032c396f1d08cb1e7ded51c961f8c117d7484',
      'index.d.ts': '0f2bacab39c6936d59720b97369845ea087d65fb138a4182b8c351c51dc8885e',
    },
    notices: OLD_NOTICES,
    platforms: {
      'darwin-arm64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: 'a138628a8022aaa8e4cc120ee6fc1ba0d80678b0ac68350ef9b3a633c2142a2f' },
      'darwin-x64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: '7eb40ff43965e37b10845f42b151b354e64695f459d542d2c481c516d290b763' },
      'linux-x64': { commit: NODE_RUN_COMMIT, run: 40118382379, sha256: 'bc7b6908328f64bb2d191e5b612aeee817d7e61e417396a7a0b9e1a7e61a2345' },
      'win32-x64': { commit: '31c465b15065f2d049bc2220493f0dc1711b6dcf', sha256: 'a0208f22a297e710690a1a293e1e22f0b9292bf959869fef7030b3578c2d36af' },
    },
  },
  'bfi-web': {
    commit: 'e88f94a4ad9047a6377c5d6a503280b5297db0e2',
    threadsCommit: 'e88f94a4ad9047a6377c5d6a503280b5297db0e2',
    files: {
      'bfi_web.js': 'e66c815d36de3edb65e23be61733c1567d9f8d9830425e91be2735c6e42f0508',
      'bfi_web.d.ts': 'df6a19ef9d2a7d3dc67daedc3755deaad5aac449c52a14b68c63fa731f6255e6',
      'bfi_web_bg.wasm': 'cc6200f3210d37462ae881081238fa8943f78152fccaa50141d911ebdf7934cd',
      'threads/bfi_web.d.ts': '52b634d7e1a0afb2b5a30e37c9cb0ac94d1f8c72ffcdefbfe612cf41d3912ecd',
      'threads/bfi_web.js': '7643da45980e1f5a1686bf5fd75a080c4db0c4b9424c970fec2e990b793d42f0',
      'threads/bfi_web_bg.wasm': '2d20dde0dbea4e6f7ce78cf3d379acd93d62fd0b7386bf5d593be95ed6428209',
      'threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.js': 'ea9b3e16cef0500d99d5aed177f72e7dc84762e78fa915c628f7aa460cd26ea0',
      'threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.no-bundler.js': '91c38c810291e74887036a1eb1a0d599c3af5cb2cb28b62e396e27e661e21228',
    },
    notices: OLD_NOTICES,
  },
};

for (const [name, record] of Object.entries(legacyRecords)) {
  test(`regression: OWN-G037 rejects the original ${name} record without run or standard library notices`, () => {
    withDir((vendorDir) => {
      writeFileSync(join(vendorDir, 'LICENSE'), 'MIT\n');
      writeFileSync(join(vendorDir, NOTICES), 'ggml\ncrates\n');
      const source = { committed: () => null };
      const problems = noticeProblems({ name, vendorDir, record, source }).join('\n');
      // Neither a mismatched file hash nor an absent sibling checkout can stand in for these checks.
      assert.match(problems, /SOURCE\.json records no CI run/);
      assert.match(problems, /THIRD_PARTY_NOTICES: needs one begin and one end marker/);
      if (name === 'bfi-node') assert.match(mixedBuildProblems(record).join('\n'), /linux-x64 addon is from run 40118382379/);
    });
  });
}

/** A package `pkg` with two files and a generated file beside it; `use` gets their paths and a reader of all of them. */
function withPackage(use) {
  withDir((dir) => {
    const [pkg, limits] = [join(dir, 'pkg'), join(dir, 'limits.ts')];
    mkdirSync(join(pkg, 'threads'), { recursive: true });
    for (const file of [join(pkg, 'a.js'), join(pkg, 'threads', 'b.js'), limits]) writeFileSync(file, 'old');
    const contents = () => [join(pkg, 'a.js'), join(pkg, 'threads', 'b.js'), limits].map((file) => (existsSync(file) ? readFileSync(file, 'utf8') : null));
    use({ dir, pkg, limits, contents });
  });
}

/** What a vendoring writes: one file replaced, a folder gone. */
const rewrite = (staged) => {
  writeFileSync(join(staged, 'a.js'), 'new');
  rmSync(join(staged, 'threads'), { recursive: true });
};

test('replaceVendored: the package and its generated file change together, and nothing else is left', () => {
  withPackage(({ dir, pkg, limits, contents }) => {
    replaceVendored(pkg, rewrite, { [limits]: 'new' });
    assert.deepEqual(contents(), ['new', null, 'new']);
    assert.deepEqual(readdirSync(dir).sort(), ['limits.ts', 'pkg']);
  });
});

test('regression: a vendoring that fails part way leaves the old set, all of it', () => {
  // regression: files were replaced one by one, and threads/ was deleted first, so an error left a mixed set.
  withPackage(({ dir, pkg, limits, contents }) => {
    const failures = {
      'while writing': () => replaceVendored(pkg, (staged) => { rewrite(staged); throw new Error('EBUSY'); }, { [limits]: 'new' }),
      'after the package was moved': () => replaceVendored(pkg, rewrite, { [limits]: 'new', [join(dir, 'missing', 'x.ts')]: 'new' }),
    };
    for (const [name, run] of Object.entries(failures)) {
      assert.throws(run, /nothing was vendored, .* is as it was: /, name);
      assert.deepEqual(contents(), ['old', 'old', 'old'], name);
      assert.deepEqual(readdirSync(dir).sort(), ['limits.ts', 'pkg'], name);
    }
  });
});

test('regression: a generated file that cannot be restored does not keep the old package away, and every failure is named', () => {
  // regression: the generated files were restored first, so a failure there left the package in the working folder.
  withPackage(({ dir, pkg, limits, contents }) => {
    const second = join(dir, 'second.ts');
    writeFileSync(second, 'old');
    // Both files are written, the move of the new package fails (its folder is gone), then neither can be restored.
    const writeText = (file, text) => {
      if (String(text) === 'old') throw new Error(`EBUSY ${file}`);
      writeFileSync(file, text);
      if (file === second) for (const name of readdirSync(dir)) if (name.startsWith('.vendoring-')) rmSync(join(dir, name, 'new'), { recursive: true });
    };
    assert.throws(() => replaceVendored(pkg, rewrite, { [limits]: 'new', [second]: 'new' }, writeText), (error) => {
      assert.equal(error.errors.length, 3);
      assert.match(error.message, /ENOENT/);
      for (const file of [limits, second]) assert.ok(error.message.includes(`${file} was not restored: EBUSY`), file);
      return true;
    });
    assert.deepEqual(contents(), ['old', 'old', 'new']);
    assert.deepEqual(readdirSync(dir).sort(), ['limits.ts', 'pkg', 'second.ts']);
  });
});

test('regression: the folder of an interrupted vendoring is named and kept, and nothing is vendored', () => {
  withPackage(({ dir, pkg, limits, contents }) => {
    const left = join(dir, '.vendoring-Ab12');
    mkdirSync(join(left, 'old'), { recursive: true });
    assert.throws(() => replaceVendored(pkg, rewrite, { [limits]: 'new' }), (error) => error.message.includes(left));
    assert.deepEqual(contents(), ['old', 'old', 'old']);
    assert.deepEqual(readdirSync(dir).sort(), ['.vendoring-Ab12', 'limits.ts', 'pkg']);
    assert.ok(existsSync(join(left, 'old')));
  });
});
