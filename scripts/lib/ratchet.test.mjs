/** The shared ratchet (`node --test scripts/lib/ratchet.test.mjs`; registered in api/scripts/checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { adjudicationsDirBeside, loadAdjudications } from './adjudications.mjs';
import { readBaseline } from './ratchet.mjs';

const RATCHET_URL = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), 'ratchet.mjs')).href;
let dir;

before(() => { dir = mkdtempSync(join(tmpdir(), 'ratchet-')); });
after(() => { rmSync(dir, { recursive: true, force: true }); });

/** Runs `reportRatchet` in a child (it exits the process) with the baseline file at `<dir>/<sub>/.g-baseline.txt`. */
function run({ sub, baseline, findings, update = false, name = 'check-g', adjudicationsDir }) {
  const guardDir = join(dir, sub);
  mkdirSync(guardDir, { recursive: true });
  const baselinePath = join(guardDir, '.g-baseline.txt');
  if (baseline !== undefined) writeFileSync(baselinePath, baseline);
  const code = `import { reportRatchet } from ${JSON.stringify(RATCHET_URL)};
await reportRatchet({ name: ${JSON.stringify(name)}, baselinePath: ${JSON.stringify(baselinePath)}, findings: ${JSON.stringify(findings)}, unit: 'things', header: 'h', fixHint: 'fix it', update: ${update}, adjudicationsDir: ${JSON.stringify(adjudicationsDir)} });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  return { ...r, baselinePath };
}

describe('readBaseline', () => {
  it('ignores comments and blanks and tolerates a missing file', () => {
    const file = join(dir, 'b.txt');
    writeFileSync(file, '# header\n\na\n  b  \n');
    assert.deepEqual([...readBaseline(file)].sort(), ['a', 'b']);
    assert.equal(readBaseline(join(dir, 'nope.txt')).size, 0);
  });
});

describe('reportRatchet', () => {
  it('passes with nothing new, fails on a new finding, and --update rewrites the baseline', () => {
    assert.equal(run({ sub: 'plain', baseline: 'a\n', findings: [{ key: 'a' }] }).status, 0);
    const added = run({ sub: 'plain', findings: [{ key: 'a' }, { key: 'b' }] });
    assert.equal(added.status, 1);
    assert.match(added.stderr, /1 NEW things/);
    const updated = run({ sub: 'plain', findings: [{ key: 'b' }, { key: 'a' }], update: true });
    assert.equal(updated.status, 0);
    assert.deepEqual([...readBaseline(updated.baselinePath)], ['a', 'b']);
    assert.match(readFileSync(updated.baselinePath, 'utf8'), /^# h\n/);
  });

  it('regression: verdicts are read from the adjudications folder beside the baseline (api and frontend guards share one module)', () => {
    const adjDir = join(dir, 'adj', 'adjudications');
    mkdirSync(adjDir, { recursive: true });
    writeFileSync(join(adjDir, 'g.mjs'), `export default { decided: 'a reason that is comfortably longer than forty characters' };\n`);
    const r = run({ sub: 'adj', baseline: '', findings: [{ key: 'decided' }] });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 adjudicated/);
    assert.equal(run({ sub: 'no-adj', baseline: '', findings: [{ key: 'decided' }] }).status, 1, 'a guard without verdicts counts it as new');
  });

  it('regression: an explicit adjudicationsDir wins over the folder beside a throw-away baseline file', () => {
    const real = join(dir, 'explicit-real', 'adjudications');
    mkdirSync(real, { recursive: true });
    writeFileSync(join(real, 'g.mjs'), `export default { decided: 'a reason that is comfortably longer than forty characters' };\n`);
    const r = run({ sub: 'explicit-tmp', baseline: '', findings: [{ key: 'decided' }], adjudicationsDir: real });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /1 adjudicated/);
  });
});

describe('loadAdjudications', () => {
  it('the verdicts directory is `adjudications/` beside the baseline file', () => {
    assert.equal(adjudicationsDirBeside(join(dir, 'x', '.g-baseline.txt')), join(dir, 'x', 'adjudications'));
  });

  it('a missing module is no verdicts', async () => {
    assert.equal((await loadAdjudications('check-none', join(dir, 'nowhere'))).size, 0);
  });
});
