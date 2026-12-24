/**
 * check-duplicate-implementations --all against a tiny temp git repo (`--repo <tmp>`): with nothing changed vs HEAD it still
 * measures the whole tree and lists every duplicate group. One small run of the real script (tsx re-run included).
 *   node --test scripts/checkDuplicateImplementations.all.test.mjs
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { git } from './lib/git.mjs';

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), 'check-duplicate-implementations.mjs');

const BODY = [
  '  const out = [];',
  '  for (const item of items) {',
  '    if (item && item.enabled) out.push({ id: item.id, label: String(item.name).trim().toLowerCase() });',
  '  }',
  '  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));',
].join('\n');

test('regression: --all lists the working tree\'s duplicate groups with nothing changed, and exits 0; an option-like --base is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bf-dup-all-'));
  try {
    const run = (args) => git(args, { cwd: dir, trim: true });
    run(['init', '-q']);
    run(['config', 'user.email', 'test@example.invalid']);
    run(['config', 'user.name', 'test']);
    run(['config', 'commit.gpgsign', 'false']);
    writeFileSync(join(dir, 'a.js'), `export function enabledLabels(items) {\n${BODY}\n}\n`);
    writeFileSync(join(dir, 'b.js'), `export function enabledLabels(items) {\n${BODY}\n}\n`);
    run(['add', '-A']);
    run(['commit', '-q', '-m', 'init']);

    const env = { ...process.env };
    for (const key of ['BUILDERFORCE_TSX', 'BUILDERFORCE_INVOKED_CWD', 'BUILDERFORCE_INVOKED_CWD_PID', 'AGENT_RUN_BASE', 'BF_CHANGE_REVIEW']) delete env[key];
    const result = spawnSync(process.execPath, [SCRIPT, '--all', '--repo', dir], { encoding: 'utf8', timeout: 180_000, env });
    const output = `${result.stdout}\n${result.stderr}`;
    assert.equal(result.status, 0, output);
    const listing = result.stdout.match(/duplicate-implementations: all (\d+) duplicate group\(s\) in the working tree:/);
    assert.ok(listing, output);
    assert.equal(Number(listing[1]), 1, output);
    assert.ok(result.stdout.includes('  exact enabledLabels — a.js:1 enabledLabels, b.js:1 enabledLabels\n'), output);
    // Nothing changed vs HEAD: the pre-existing pair persists, so it does not fail the gate.
    assert.match(result.stdout, /no duplicate implementation fails the gate \(scope: \.\)/, output);

    // A base that git would read as an option is refused before any git diff runs.
    const refused = spawnSync(process.execPath, [SCRIPT, '--repo', dir, '--base=--output=x'], { encoding: 'utf8', timeout: 180_000, env, cwd: dir });
    assert.equal(refused.status, 1, `${refused.stdout}\n${refused.stderr}`);
    assert.match(refused.stderr, /--base --output=x: a base never starts with "-"/);
    assert.equal(existsSync(join(dir, 'x')), false, 'git diff never ran with --output=x');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
