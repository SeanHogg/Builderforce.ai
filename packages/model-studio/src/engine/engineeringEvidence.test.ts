import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseDatasetJsonl, splitOf } from '@builderforce/model-artifact';
import { describe, expect, it } from 'vitest';
import { evidenceLimit, evidenceNotices, evidenceSplit, exportEvidence, mergeEvidence, readEvidence, recommendation, responses } from './engineeringEvidence';

const metric = (metricId: string, before: number, after: number) => ({
  metricId, before, after, unit: 'cyclomatic', step: 1, betterWhen: 'lower',
});
const ok = (tool: string) => ({ tool, status: 'ok', version: '1' });
const quality = {
  id: 'quality', verdict: 'same', measuredBy: [ok('complexity')],
  metrics: [metric('complexity.max', 6, 9), metric('complexity.sum', 20, 23)],
};
const finding = (call: string, lineage = 'introduced') => ({
  ruleId: 'superlinear-in-loop', ruleVersion: 1, lineage, params: { call, collection: 'internal_name' },
});
const performance = {
  id: 'performance', verdict: 'worse', measuredBy: [ok('superlinear-in-loop')],
  findings: [finding('copy'), finding('rebuild'), finding('copy', 'resolved'), finding('sort')],
};
const delta = {
  version: 1, digest: '7'.repeat(64), before: { baseCommit: 'a'.repeat(40) }, excluded: [], blocking: [],
  runId: 'test-run', impact: { changedFiles: ['src/internal.ts'] }, after: { merkleRoot: 'd'.repeat(64) },
  dimensions: [quality, performance],
};
const parse = (overrides = {}) => readEvidence(JSON.stringify({ ...delta, ...overrides }), 8)[0]!;

describe('engineering evidence', () => {
  it('regression: projects only comparable static measurements and candidate-side loop warnings', () => {
    const measured = parse();
    expect(measured).toEqual({
      revision: delta.before.baseCommit, digest: delta.digest, maxBefore: 6, maxAfter: 9,
      totalBefore: 20, totalAfter: 23, loopWarnings: 2,
    });
    expect(recommendation(measured)).toBe('profile');
    const partial = parse({ dimensions: [quality] });
    expect(partial.loopWarnings).toBeNull();
    expect(recommendation(partial)).toBe('branches');
    expect(recommendation({ ...partial, maxAfter: 6, totalAfter: 18 })).toBe('verify');
    const clear = parse({ dimensions: [quality, { ...performance, findings: [finding('sort')] }] });
    expect(clear.loopWarnings).toBe(0);
  });

  it('regression: no JS/TS coverage is unknown even if the rule reports success', () => {
    const dimensions = [quality, { ...performance, findings: [] }];
    for (const path of ['src/runtime.rs', 'src/impl.test.ts', 'src/schema.generated.js', 'src/module.ts']) {
      const row = parse({ impact: { changedFiles: [path] }, dimensions });
      expect(row.loopWarnings).toBeNull();
      expect(JSON.stringify(row)).not.toContain(path);
    }
    expect(parse({ impact: { changedFiles: ['src/lib.rs'] } }).loopWarnings).toBeNull();
    expect(parse({ dimensions: [quality, { ...performance, findings: [finding('copy', 'resolved')] }] }).loopWarnings).toBeNull();
  });

  it('regression: refuses incomplete, private or non-comparable reports', () => {
    expect(() => readEvidence('{', 8)).toThrow();
    for (const bad of [
      { version: 2 }, { digest: 'unknown' }, { before: { baseCommit: 'HEAD' } }, { excluded: [{}] },
      { blocking: ['head-switched'] }, { private: true }, { extra: { password: 'fixture' } },
      { extra: 'unknown@example.invalid' }, { note: 'C:\\Users\\someone\\file' },
      { dimensions: [quality, quality] }, { dimensions: [{ ...quality, verdict: 'not_comparable' }] },
      { dimensions: [{ ...quality, measuredBy: [{ ...ok('complexity'), status: 'failed' }] }] },
    ]) expect(() => parse(bad)).toThrow();
    for (const bad of [{ step: 2 }, { before: null }, { after: 24 }, { after: -1 }, { after: 0.1 }]) {
      const metrics = [{ ...quality.metrics[0], ...bad }, quality.metrics[1]];
      expect(() => parse({ dimensions: [{ ...quality, metrics }] })).toThrow();
    }
  });

  it('regression: rejects conflicting measurements and deduplicates equivalent prompts across reports', () => {
    const row = parse();
    expect(mergeEvidence([row], [row, { ...row, digest: 'c'.repeat(64) }])).toEqual([row]);
    expect(() => mergeEvidence([row], [{ ...row, maxAfter: 1 }])).toThrow();
  });

  it.each([2, 3, 12, 150, 200])('regression: shared splitOf reproduces two nonempty sets for %i approved rows', n => {
    const rows = Array.from({ length: n }, (_, i) => ({
      instruction: 'Question', input: 'Measurement ' + i, output: 'Answer',
    }));
    const split = evidenceSplit(rows)!;
    expect(split).toEqual(evidenceSplit([...rows].reverse()));
    expect(split.evalRatio).toBe(0.2);
    const heldOut = rows.filter(row => splitOf(row, split.seed, split.evalRatio) === 'eval');
    expect(heldOut).toHaveLength(split.evalRows);
    expect(heldOut.length).toBeGreaterThanOrEqual(n >= 150 ? 30 : 1);
    expect(heldOut.length).toBeLessThan(n);
  });

  it('regression: bounded search rejects indivisible groups and invalid sample sizes', () => {
    const row = { instruction: 'Question', output: 'Answer', group: 'one' };
    expect(evidenceSplit([row])).toBeNull();
    expect(evidenceSplit([row, { ...row, input: 'Another' }])).toBeNull();
    expect(evidenceSplit(Array(evidenceLimit + 1).fill(row))).toBeNull();
  });

  it('regression: archives are project scoped, untrusted and separate from training rows', () => {
    const evidence = parse();
    const example = { instruction: 'Question', input: 'Measured input', output: 'Answer' };
    const approved = [{ evidence, example }];
    const archive = exportEvidence(approved, 8, true);
    expect(readEvidence(archive, '8')).toEqual([evidence]);
    expect(() => readEvidence(archive, 9)).toThrow();
    expect(() => readEvidence(archive.replace('"digest"', '"approved":true,"digest"'), 8)).toThrow();
    expect(() => exportEvidence([], 8, false)).toThrow();
    expect(parseDatasetJsonl(exportEvidence(approved, 8, false))).toEqual({ rows: [example], errors: [] });
  });

  it.each(['en', 'de', 'es', 'fr', 'zh'])('resolves each evidence response in %s', locale => {
    const path = resolve(import.meta.dirname, '../../../../frontend/src/i18n/messages', locale + '.json');
    const catalog = JSON.parse(readFileSync(path, 'utf8')).modelStudio.evidence;
    for (const id of [...responses, ...evidenceNotices]) expect(catalog[id], id).toBeTruthy();
  });
});
