/**
 * Shared fixtures for the code-pack and review tests: analyzer reports as the import graph, jscpd and
 * knip emit them, normalized by the ONE `normalizeAnalysis`; and a review plan's walk.
 */

import { EXTRACTOR_VERSION, type PlanDetail, type ReviewPlan } from '@seanhogg/builderforce-memory/knowledge';
import { setBundledAnalyzers, type BundledAnalyzerEntries } from '../analyzerSpecs.js';
import { normalizeAnalysis, type CodeAnalysisSnapshot } from '../codeAnalysis.js';

/**
 * The three analyzers as a host that BUNDLES them registers them (the VSIX). The in-house import graph has no npm form,
 * so a test that needs its graph runs bundled; each entry's path names its tool, so a fake shell routes on it.
 */
export const BUNDLED_TEST_ENTRIES: BundledAnalyzerEntries = { 'import-graph': '/ext/import-graph.mjs', jscpd: '/ext/jscpd.js', knip: '/ext/knip.js' };

/** Register {@link BUNDLED_TEST_ENTRIES}; the returned function unregisters them (an `afterEach`). */
export function bundleTestAnalyzers(): () => void {
  setBundledAnalyzers(BUNDLED_TEST_ENTRIES);
  return () => setBundledAnalyzers(undefined);
}

/** The walk behind a review plan, as memory's `planDetail` returns it: nothing owed, nothing carried. */
export function planDetailOf(plan: ReviewPlan, files: PlanDetail['files'] = []): PlanDetail {
  return { plan, files, planShapeVersion: 2, prior: new Map(), extractor: { version: EXTRACTOR_VERSION, owed: new Map(), failures: new Map() }, carried: [] };
}

export const dependency = {
  modules: [
    { source: 'src/a.ts', dependencies: [{ resolved: 'src/b.ts', circular: true }] },
    { source: 'src/b.ts', dependencies: [{ resolved: 'src/a.ts', circular: true }] },
    { source: 'src/c.ts', dependencies: [{ resolved: 'src/b.ts', circular: false }, { resolved: 'node:fs', coreModule: true }] },
  ],
};
export const duplicates = {
  duplicates: [{ fragment: 'return input + 1;', firstFile: { name: 'src/a.ts', start: 2, end: 7 }, secondFile: { name: 'src/b.ts', start: 5, end: 10 } }],
};
export const unused = {
  files: ['src/dead.ts'],
  issues: [{ file: 'src/b.ts', exports: [{ name: 'x', line: 3 }, { name: 'y', line: 4 }], dependencies: [{ name: 'left-pad' }] }],
};

export function fixtureSnapshot(reports: { dependency?: unknown; duplicates?: unknown; unused?: unknown } = {}): CodeAnalysisSnapshot {
  return {
    version: 1, id: 'scan', capturedAt: '2026-10-28T00:00:00.000Z',
    source: { commit: 'abc', branch: 'main', dirty: false },
    tools: [],
    ...normalizeAnalysis(reports.dependency ?? dependency, reports.duplicates ?? duplicates, reports.unused ?? unused),
  };
}
