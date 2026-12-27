import { MODEL_STUDIO_TABS } from '../ModelStudio';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { assessment, compatibleRun, metrics, phases, pinnedBase, readReport, reportLimit, statusKeys } from './optimization';
import { job, report, revision, baseRepo } from '../testing/optimization.test-util';

describe('optimization evidence', () => {
  it('regression: requires a fixed model revision and a matching project', () => {
    expect(pinnedBase(baseRepo, revision)).toBe(true);
    expect(pinnedBase('user/name', 'main')).toBe(false);
    expect(pinnedBase('../weights', revision)).toBe(false);
    expect(compatibleRun(job, '7')).toBe(true);
    expect(compatibleRun(job, 8)).toBe(false);
    expect(compatibleRun({ ...job, executor: 'browser-webgpu' }, 7)).toBe(false);
  });

  it('regression: never substitutes a missing measure or accepts a report for another experiment', () => {
    const json = JSON.stringify(report);
    expect(readReport(json, job)).toEqual(report);
    expect(readReport(json, { ...job, status: 'running' })).toBeNull();
    expect(readReport(' '.repeat(reportLimit) + json, job)).toBeNull();
    expect(readReport('{', job)).toBeNull();
    for (const invalid of [
      { jobId: 'other' }, { datasetId: 'x' }, { baseRepo: 'test/b' }, { baseRevision: 'd'.repeat(40) },
      { version: 2 }, { memoryKind: 'unknown' }, { evalRows: 0 }, { trainRows: -1 },
      { baseline: {} }, { candidate: { ...report.candidate, loadMs: 0 } },
      { candidate: { ...report.candidate, rougeL: 2 } }, { candidate: { ...report.candidate, peakBytes: 2.5 } },
    ]) expect(readReport(JSON.stringify({ ...report, ...invalid }), job)).toBeNull();
  });

  it('distinguishes a quality regression, a resource tradeoff, a tie and a candidate for review', () => {
    expect(assessment(report)).toBe('review');
    expect(assessment({ ...report, candidate: report.baseline })).toBe('unchanged');
    expect(assessment({ ...report, candidate: { ...report.candidate, rougeL: 0.4 } })).toBe('qualityDrop');
    expect(assessment({ ...report, candidate: { ...report.candidate, tokensPerSec: 10 } })).toBe('tradeoff');
    expect(assessment({ ...report, candidate: { ...report.candidate, peakBytes: 200000000 } })).toBe('tradeoff');
  });

  it.each(['de', 'en', 'es', 'fr', 'zh'])('resolves the optimization registries in %s', locale => {
    const file = resolve(import.meta.dirname, '../../../../frontend/src/i18n/messages', locale + '.json');
    const { modelStudio } = JSON.parse(readFileSync(file, 'utf8'));
    for (const tab of MODEL_STUDIO_TABS) expect(modelStudio.tab[tab], tab).toBeTruthy();
    for (const id of [...phases, ...metrics.map(m => m.key), 'rss', 'cuda', 'trace', 'file',
      'review', 'qualityDrop', 'tradeoff', 'unchanged', ...Object.values(statusKeys)]) {
      expect(modelStudio.optimize[id], id).toBeTruthy();
    }
  });
});
