/** The signal counting behind `check-code-signals.mjs` (plain node:test; registered in checks.manifest.mjs). */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  baselineText, candidatePaths, compileSignals, countSignals, isSignalTestPath as isTestFile, lowerBaselines, readSignals, signalFindings, signalsFileText,
} from './codeSignals.mjs';

const signal = (over) => ({ id: 'X1', title: 't', pattern: 'foo\\(', include: ['api/src/**'], baseline: 2, target: 0, phase: '0', ...over });
const files = (...entries) => entries.map(([path, text]) => ({ path, text }));

test('counts regex matches in files an include glob names, and never in tests or excluded files', () => {
  const compiled = compileSignals([signal({ exclude: ['**/skip/**'] })]);
  const counts = countSignals(compiled, files(
    ['api/src/a.ts', 'foo( foo( bar'],
    ['api/src/b.ts', 'foo('],
    ['api/src/a.test.ts', 'foo( foo('],
    ['api/src/__tests__/c.ts', 'foo('],
    ['api/src/skip/d.ts', 'foo('],
    ['frontend/src/e.ts', 'foo('],
  ));
  assert.equal(counts.get('X1'), 3);
});

test('regression: tests are excluded from every signal, whatever its globs say', () => {
  assert.equal(isTestFile('api/src/x.spec.tsx'), true);
  assert.equal(isTestFile('api/src/__tests__/x.ts'), true);
  assert.equal(isTestFile('api/src/x.ts'), false);
  const compiled = compileSignals([signal({ include: ['**'] })]);
  assert.equal(countSignals(compiled, files(['anything.test.ts', 'foo('])).get('X1'), 0);
});

test('flags apply (multiline anchors), and a pattern that is global-by-flag is not doubled', () => {
  const compiled = compileSignals([signal({ pattern: '^import ', flags: 'mg' })]);
  assert.equal(countSignals(compiled, files(['api/src/a.ts', 'import a\nimport b\nx import c'])).get('X1'), 2);
});

test('countFiles counts each matching file once', () => {
  const compiled = compileSignals([signal({ countFiles: true })]);
  assert.equal(countSignals(compiled, files(['api/src/a.ts', 'foo( foo('], ['api/src/b.ts', 'foo('], ['api/src/c.ts', 'none'])).get('X1'), 2);
});

test('a slash-free include matches the basename anywhere (the /walk rule)', () => {
  const compiled = compileSignals([signal({ include: ['planLimitsGuard.ts'] })]);
  assert.equal(countSignals(compiled, files(['api/src/deep/planLimitsGuard.ts', 'foo('], ['api/src/other.ts', 'foo('])).get('X1'), 1);
});

test('manual signals are never compiled or counted, and every counted signal reads 0 when nothing matches', () => {
  const compiled = compileSignals([signal(), signal({ id: 'M1', manual: true, pattern: undefined, include: undefined })]);
  assert.deepEqual([...countSignals(compiled, [])], [['X1', 0]]);
});

test('candidatePaths keeps only the paths some signal counts', () => {
  const compiled = compileSignals([signal()]);
  assert.deepEqual(candidatePaths(compiled, ['api/src/a.ts', 'api/src/a.test.ts', 'docs/x.md']), ['api/src/a.ts']);
});

test('the baseline keys are <id>#1..<id>#baseline and the findings <id>#1..<id>#now', () => {
  const signals = [signal(), signal({ id: 'M1', manual: true, baseline: 9 })];
  assert.equal(baselineText(signals), 'X1#1\nX1#2\n');
  const findings = signalFindings(signals, new Map([['X1', 4]]));
  assert.deepEqual(findings.map((f) => f.key), ['X1#1', 'X1#2', 'X1#3', 'X1#4']);
  const baseline = new Set(baselineText(signals).split('\n').filter(Boolean));
  const added = findings.filter((f) => !baseline.has(f.key));
  assert.equal(added.length, 2);
  assert.equal(added[0].detail, 'X1 4/2 (target 0): t');
});

test('regression: a count above its baseline fails (new keys), at or below it does not', () => {
  const signals = [signal()];
  const baseline = new Set(baselineText(signals).split('\n').filter(Boolean));
  const added = (n) => signalFindings(signals, new Map([['X1', n]])).filter((f) => !baseline.has(f.key)).length;
  assert.equal(added(3), 1);
  assert.equal(added(2), 0);
  assert.equal(added(0), 0);
});

test('regression: --update lowers a baseline and never raises one', () => {
  const signals = [signal({ id: 'A', baseline: 5 }), signal({ id: 'B', baseline: 5 }), signal({ id: 'M', manual: true, baseline: 3 })];
  const { signals: next, refused } = lowerBaselines(signals, new Map([['A', 2], ['B', 9]]));
  assert.deepEqual(next.map((s) => [s.id, s.baseline]), [['A', 2], ['B', 5], ['M', 3]]);
  assert.deepEqual(refused, [{ id: 'B', baseline: 5, now: 9 }]);
});

test('--rebaseline (the one-time seeding) takes the measured count up or down', () => {
  const { signals: next, refused } = lowerBaselines([signal({ id: 'A', baseline: 5 }), signal({ id: 'B', baseline: 5 })], new Map([['A', 2], ['B', 9]]), { rebaseline: true });
  assert.deepEqual(next.map((s) => s.baseline), [2, 9]);
  assert.deepEqual(refused, []);
});

test('readSignals refuses a table a guard could not trust', () => {
  const dir = mkdtempSync(join(tmpdir(), 'code-signals-'));
  try {
    const write = (value) => { const p = join(dir, 's.json'); writeFileSync(p, JSON.stringify(value)); return p; };
    assert.equal(readSignals(write({ signals: [signal()] })).length, 1);
    assert.throws(() => readSignals(write({})), /expected/);
    assert.throws(() => readSignals(write({ signals: [signal(), signal()] })), /duplicated/);
    assert.throws(() => readSignals(write({ signals: [signal({ baseline: -1 })] })), /baseline/);
    assert.throws(() => readSignals(write({ signals: [signal({ include: [] })] })), /include/);
    assert.equal(readSignals(write({ signals: [{ id: 'M', title: 't', manual: true, baseline: 1, target: 0, phase: '1' }] })).length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('regression: --update keeps code-signals.json one signal per line and round-trips it exactly', () => {
  const tricky = signal({ id: 'Q1', pattern: '"a":\s*\{|,"b"', include: ['api/src/**', 'frontend/src/**'], note: 'a, "quoted" note' });
  const document = { $comment: 'c', signals: [] };
  const text = signalsFileText(document, [signal(), tricky]);
  assert.deepEqual(JSON.parse(text), { $comment: 'c', signals: [signal(), tricky] });
  const lines = text.split('\n');
  assert.equal(lines.length, 8);
  assert.match(lines[3], /^ {4}\{ "id": "X1", .* \},$/);
  assert.match(lines[4], /^ {4}\{ "id": "Q1", .* \}$/);
  assert.ok(text.endsWith('}\n'));
});
