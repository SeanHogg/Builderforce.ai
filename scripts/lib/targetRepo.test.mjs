/** The --repo target of the measuring scripts, pinned: resolution, base lookup in the TARGET repo, manifests. Run with plain `node --test`. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { git } from './git.mjs';
import { INVOKED_CWD_ENV, listScopeManifests, manifestPathspecs, rememberInvokedCwd, resolveTargetRepo } from './targetRepo.mjs';

/** A throwaway git repo with one commit holding `files`. */
function repoWith(files) {
  const dir = mkdtempSync(join(tmpdir(), 'bf-target-repo-'));
  const run = (args) => git(args, { cwd: dir, trim: true });
  run(['init', '-q']);
  run(['config', 'user.email', 'test@example.invalid']);
  run(['config', 'user.name', 'test']);
  run(['config', 'commit.gpgsign', 'false']);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  run(['add', '-A']);
  run(['commit', '-q', '-m', 'init']);
  return { dir, run };
}

test('no --repo is the tool repo, with no git call (the default invocation is unchanged)', () => {
  const calls = [];
  const repo = resolveTargetRepo(undefined, { invokedCwd: '/somewhere', toolRepo: '/tools', git: (args) => { calls.push(args); return ''; } });
  assert.equal(repo, '/tools');
  assert.deepEqual(calls, []);
});

test('a relative --repo resolves against the INVOKING directory, to the checkout top level', () => {
  const calls = [];
  const repo = resolveTargetRepo('builderforce-inference', {
    invokedCwd: '/code/agentic', toolRepo: '/tools',
    git: (args, opts) => { calls.push([args.join(' '), opts.cwd]); return '/code/agentic/builderforce-inference\n'; },
  });
  assert.equal(repo, resolve('/code/agentic/builderforce-inference'));
  assert.deepEqual(calls, [['rev-parse --show-toplevel', resolve('/code/agentic', 'builderforce-inference')]]);
});

test('a --repo that is not a git checkout is an error, never a fallback to the tool repo', () => {
  const git = () => { throw new Error('fatal: not a git repository'); };
  assert.throws(() => resolveTargetRepo('nope', { invokedCwd: '/x', toolRepo: '/tools', git }), /--repo nope: .* is not inside a git checkout \(fatal: not a git repository\)/);
});

test('regression: --repo resolves the base in the TARGET repo, not in the tool repo', () => {
  const target = repoWith({ 'crates/a/src/lib.rs': 'pub fn a() {}\n' });
  try {
    const base = target.run(['rev-parse', 'HEAD']);
    const repo = resolveTargetRepo(target.dir, { invokedCwd: process.cwd(), toolRepo: resolve('.') });
    assert.equal(git(['rev-parse', '--verify', `${base.slice(0, 7)}^{commit}`], { cwd: repo, trim: true }), base);
    // The target's own commit is unknown to the tool repo (this checkout), which is why the lookup must go to the target.
    assert.throws(() => git(['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd: resolve('.'), trim: true }));
  } finally {
    rmSync(target.dir, { recursive: true, force: true });
  }
});

test('the invoking directory survives the tsx re-run, and an inherited value never wins on the first run', () => {
  const env = { [INVOKED_CWD_ENV]: '/inherited-from-a-parent' };
  assert.equal(rememberInvokedCwd(env, '/first'), '/first');
  env.BUILDERFORCE_TSX = '1';
  assert.equal(rememberInvokedCwd(env, '/code/packages/code'), '/first');
  assert.equal(env[INVOKED_CWD_ENV], '/first');
});

test('lists every ecosystem\'s manifests, Cargo crates included', () => {
  const target = repoWith({
    'Cargo.toml': '[workspace]\n', 'crates/a/Cargo.toml': '[package]\n', 'svc/go.mod': 'module m\n', 'py/pyproject.toml': '\n',
    'web/package.json': '{}\n', 'App/App.csproj': '<Project/>\n', 'crates/a/src/lib.rs': '\n',
  });
  try {
    const names = ['package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml'];
    const isScopeManifestPath = (p) => names.includes(p.split('/').pop()) || p.endsWith('.csproj');
    const listed = listScopeManifests(target.dir, { names, isScopeManifestPath, skipDirs: [] }).sort();
    assert.deepEqual(listed, ['App/App.csproj', 'Cargo.toml', 'crates/a/Cargo.toml', 'py/pyproject.toml', 'svc/go.mod', 'web/package.json']);
    assert.deepEqual(manifestPathspecs(['Cargo.toml']), [':(glob)**/Cargo.toml', ':(glob)**/*.csproj']);
  } finally {
    rmSync(target.dir, { recursive: true, force: true });
  }
});
