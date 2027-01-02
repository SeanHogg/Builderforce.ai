/** repoFiles: the git listing and its disk-walk fallback (plain node:test; real temp git repos, no mocks). */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDirLister } from './dirLister.mjs';
import { collectModuleSources } from './moduleImports.mjs';
import { gitKnown, gitListed, listRepoFiles } from './repoFiles.mjs';
import { findTsconfigProjects } from './tsconfigPaths.mjs';

function touch(root, name) {
  const full = join(root, name);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, 'x');
}

/** A temp directory holding `files`; run inside it, always removed. */
function withDir(files, run) {
  const root = mkdtempSync(join(tmpdir(), 'repo-files-'));
  try {
    for (const name of files) touch(root, name);
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** A real git repo: `tracked` are added to the index, `untracked` are not, `.gitignore` is written from `ignore`. */
function withRepo({ tracked = [], untracked = [], ignore = [] }, run) {
  return withDir([], (root) => {
    execFileSync('git', ['init', '-q'], { cwd: root, stdio: 'ignore' });
    writeFileSync(join(root, '.gitignore'), `${ignore.join('\n')}\n`);
    for (const name of [...tracked, ...untracked]) touch(root, name);
    if (tracked.length > 0) execFileSync('git', ['add', '--', ...tracked], { cwd: root, stdio: 'ignore' });
    return run(root);
  });
}

/** Runs `run` with git unable to find a repository above the temp dir, so the walk fallback is what answers. */
function withoutGitRepo(files, run) {
  const saved = process.env.GIT_CEILING_DIRECTORIES;
  process.env.GIT_CEILING_DIRECTORIES = tmpdir();
  try {
    return withDir(files, run);
  } finally {
    if (saved === undefined) delete process.env.GIT_CEILING_DIRECTORIES;
    else process.env.GIT_CEILING_DIRECTORIES = saved;
  }
}

const sorted = (list) => [...list].sort();

test('gitListed lists tracked and untracked files and leaves ignored ones out', () => {
  withRepo({ tracked: ['a.ts', 'sub/b.ts'], untracked: ['c.ts', 'sub/d.ts', 'ignored/e.ts'], ignore: ['ignored/'] }, (root) => {
    assert.deepEqual(sorted(gitListed(root, ['.']) ?? []), ['.gitignore', 'a.ts', 'c.ts', 'sub/b.ts', 'sub/d.ts']);
  });
});

test('gitListed limits the listing to the pathspecs', () => {
  withRepo({ tracked: ['a.ts', 'sub/b.ts'], untracked: ['sub/c.ts'] }, (root) => {
    assert.deepEqual(sorted(gitListed(root, ['sub']) ?? []), ['sub/b.ts', 'sub/c.ts']);
  });
});

test('gitListed is undefined where git cannot answer', () => {
  withoutGitRepo(['a.ts'], (root) => {
    assert.equal(gitListed(root, ['.']), undefined);
  });
});

test('gitKnown knows the listed files and the directories that hold them, whatever their case, and keeps what is outside the root', () => {
  withRepo({ tracked: ['a.ts', 'Sub/deep/B.ts'], untracked: ['c.ts', 'ignored/e.ts'], ignore: ['ignored/'] }, (root) => {
    const known = gitKnown(root);
    for (const name of ['.', 'a.ts', 'c.ts', 'Sub', 'Sub/deep', 'Sub/deep/B.ts', 'sub/deep/b.ts']) assert.equal(known(join(root, name)), true, name);
    for (const name of ['ignored', 'ignored/e.ts', 'none.ts']) assert.equal(known(join(root, name)), false, name);
    assert.equal(known(join(root, '..', 'elsewhere.ts')), true);
  });
});

test('gitKnown is undefined where git cannot answer, and a lister without it lists the disk', () => {
  withoutGitRepo(['a.ts'], (root) => {
    const known = gitKnown(root);
    assert.equal(known, undefined);
    assert.deepEqual(createDirLister({ keeps: known }).list(root).map((entry) => entry.name), ['a.ts']);
  });
});

test('regression: the source-package walks skip an ignored folder and still check a new untracked source file', () => {
  withRepo({
    tracked: ['app/old.ts'],
    untracked: ['app/new.ts', 'app/old.js', 'scratch/app/copy.ts'],
    ignore: ['/scratch/', 'app/*.js'],
  }, (root) => {
    for (const dir of ['app', 'scratch/app']) writeFileSync(join(root, dir, 'tsconfig.json'), '{ "include": ["."] }');
    const lister = createDirLister({ keeps: gitKnown(root) });
    const sources = collectModuleSources(root, undefined, lister.list);
    assert.deepEqual(sorted(sources), [join(root, 'app', 'new.ts'), join(root, 'app', 'old.ts')]);
    assert.deepEqual(findTsconfigProjects(root, { listDir: lister.list }).map((project) => project.relative), ['app/tsconfig.json']);
    assert.equal(lister.isFile(join(root, 'app', 'new.ts')), true);
    assert.equal(lister.isFile(join(root, 'scratch', 'app', 'copy.ts')), false);
    // An emitted file beside its source is ignored by git and must still be seen by the rule that looks for it.
    assert.ok(lister.listAll(join(root, 'app')).some((entry) => entry.name === 'old.js'));
  });
});

test('listRepoFiles in a git repo lists tracked plus untracked and excludes ignored files', () => {
  withRepo({ tracked: ['a.ts'], untracked: ['b.ts', 'dist/c.ts'], ignore: ['dist/'] }, (root) => {
    assert.deepEqual(sorted(listRepoFiles(root, { pathspecs: ['.'], skipDirs: [] })), ['.gitignore', 'a.ts', 'b.ts']);
  });
});

test('listRepoFiles falls back to the disk walk: relative POSIX paths, skipDirs not entered', () => {
  withoutGitRepo(['a.ts', 'sub/deep/b.ts', 'node_modules/c.ts', 'sub/node_modules/d.ts'], (root) => {
    assert.deepEqual(sorted(listRepoFiles(root, { pathspecs: ['.'], skipDirs: ['node_modules'] })), ['a.ts', 'sub/deep/b.ts']);
  });
});

test('listRepoFiles fallback walks only the walkRoots', () => {
  withoutGitRepo(['a.ts', 'sub/b.ts', 'other/c.ts'], (root) => {
    assert.deepEqual(sorted(listRepoFiles(root, { pathspecs: ['.'], walkRoots: ['sub'], skipDirs: [] })), ['sub/b.ts']);
  });
});

test('listRepoFiles fallback: a missing walk root throws, and contributes nothing with tolerateVanished', () => {
  withoutGitRepo(['a.ts'], (root) => {
    assert.throws(() => listRepoFiles(root, { pathspecs: ['.'], walkRoots: ['gone'], skipDirs: [] }));
    assert.deepEqual(listRepoFiles(root, { pathspecs: ['.'], walkRoots: ['gone', '.'], skipDirs: [], tolerateVanished: true }), ['a.ts']);
  });
});

test('regression: an empty git listing is "no files" by default, and a disk walk with emptyMeansUnknown', () => {
  withRepo({ untracked: ['sub/a.txt'] }, (root) => {
    // Nothing matches '*package.json' in git, but the disk has one the listing could not see (a nested ignored copy).
    touch(root, 'x/package.json');
    writeFileSync(join(root, '.gitignore'), 'x/\n');
    assert.deepEqual(listRepoFiles(root, { pathspecs: ['*package.json'], skipDirs: [] }), []);
    // The walk is not limited by the pathspec, so it lists the disk (the caller filters).
    assert.ok(listRepoFiles(root, { pathspecs: ['*package.json'], skipDirs: ['.git'], emptyMeansUnknown: true }).includes('x/package.json'));
  });
});

test('regression: gitListed reports why git could not answer (BF_REPO_FILES_DEBUG) and still returns undefined', () => {
  const savedEnv = process.env.BF_REPO_FILES_DEBUG;
  const savedWrite = process.stderr.write;
  const lines = [];
  process.env.BF_REPO_FILES_DEBUG = '1';
  process.stderr.write = (chunk) => (lines.push(String(chunk)), true);
  try {
    withoutGitRepo(['a.ts'], (root) => {
      assert.equal(gitListed(root, ['.']), undefined);
    });
  } finally {
    process.stderr.write = savedWrite;
    if (savedEnv === undefined) delete process.env.BF_REPO_FILES_DEBUG;
    else process.env.BF_REPO_FILES_DEBUG = savedEnv;
  }
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^repoFiles: git ls-files failed in .*walking the disk instead: /);
});

test('gitListed stays quiet about a git failure unless BF_REPO_FILES_DEBUG is set', () => {
  const savedEnv = process.env.BF_REPO_FILES_DEBUG;
  const savedWrite = process.stderr.write;
  const lines = [];
  delete process.env.BF_REPO_FILES_DEBUG;
  process.stderr.write = (chunk) => (lines.push(String(chunk)), true);
  try {
    withoutGitRepo(['a.ts'], (root) => {
      assert.equal(gitListed(root, ['.']), undefined);
    });
  } finally {
    process.stderr.write = savedWrite;
    if (savedEnv !== undefined) process.env.BF_REPO_FILES_DEBUG = savedEnv;
  }
  assert.deepEqual(lines, []);
});

/** Runs `run` with BF_REPO_FILES_DEBUG unset and stderr captured; returns the captured lines. */
function captureStderr(run) {
  const savedEnv = process.env.BF_REPO_FILES_DEBUG;
  const savedWrite = process.stderr.write;
  const lines = [];
  delete process.env.BF_REPO_FILES_DEBUG;
  process.stderr.write = (chunk) => (lines.push(String(chunk)), true);
  try {
    run();
  } finally {
    process.stderr.write = savedWrite;
    if (savedEnv !== undefined) process.env.BF_REPO_FILES_DEBUG = savedEnv;
  }
  return lines;
}

const failing = (error) => () => {
  throw error;
};

test('regression: gitListed always reports a non-routine git failure (timeout) and still returns undefined', () => {
  const timeout = Object.assign(new Error('spawnSync git ETIMEDOUT\nsecond line'), { code: 'ETIMEDOUT' });
  const lines = captureStderr(() => assert.equal(gitListed('/some/root', ['.'], failing(timeout)), undefined));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^repoFiles: git ls-files failed in \/some\/root, walking the disk instead: spawnSync git ETIMEDOUT\n$/);
});

test('regression: gitListed reports a maxBuffer overflow', () => {
  const overflow = Object.assign(new Error('spawnSync git ENOBUFS'), { code: 'ENOBUFS' });
  const lines = captureStderr(() => assert.equal(gitListed('/r', ['.'], failing(overflow)), undefined));
  assert.equal(lines.length, 1);
});

test('regression: gitListed stays quiet for ENOENT (no git binary) and "not a git repository"', () => {
  const noGit = Object.assign(new Error('spawnSync git ENOENT'), { code: 'ENOENT' });
  const notRepo = Object.assign(new Error('Command failed: git ls-files\nfatal: not a git repository'), { stderr: 'fatal: not a git repository' });
  const lines = captureStderr(() => {
    assert.equal(gitListed('/r', ['.'], failing(noGit)), undefined);
    assert.equal(gitListed('/r', ['.'], failing(notRepo)), undefined);
  });
  assert.deepEqual(lines, []);
});

test('regression: a non-ASCII filename comes back unescaped (no quoted octal form)', () => {
  const name = 'sub/café-日本.ts';
  withRepo({ tracked: [name], untracked: ['über.ts'] }, (root) => {
    const listed = sorted(listRepoFiles(root, { pathspecs: ['.'], skipDirs: [] }));
    assert.ok(listed.includes(name), `expected ${name} in ${JSON.stringify(listed)}`);
    assert.ok(listed.includes('über.ts'));
    assert.ok(!listed.some((file) => file.includes('\\') || file.startsWith('"')));
  });
});

test('regression: gitListed reports git\'s own stderr line (Buffer or string) instead of "Command failed"', () => {
  const asString = Object.assign(new Error('Command failed: git ls-files -z\nfatal: bad pathspec'), { stderr: 'fatal: bad pathspec\n' });
  const asBuffer = Object.assign(new Error('Command failed: git ls-files -z'), { stderr: Buffer.from('\nfatal: bad pathspec\n') });
  for (const error of [asString, asBuffer]) {
    const lines = captureStderr(() => assert.equal(gitListed('/r', ['.'], failing(error)), undefined));
    assert.equal(lines.length, 1);
    assert.ok(lines[0].includes('fatal: bad pathspec'), lines[0]);
    assert.ok(!lines[0].includes('Command failed'), lines[0]);
  }
});
