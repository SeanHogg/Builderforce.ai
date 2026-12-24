/**
 * Every best-effort read of the stall census falls back AND REPORTS (`censusFallback` →
 * `reportedFallback`) under its own operation name — never a silent `.catch(() => …)`, which hides
 * a broken query behind a census that reads every ticket as streak-free, unstaffed or idle. A
 * source guard (as `stallCensus.test.ts` uses for the lane-authority load) plus the helper's own
 * behaviour.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

// `reportedFallback` itself (report at warning level, return the fallback) is the reporter's own
// contract; here it records what `censusFallback` hands it.
const reported = vi.hoisted(() => ({ calls: [] as Array<{ error: unknown; details: Record<string, unknown> }> }));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportedFallback: <T>(fallback: T, details: Record<string, unknown>) => (error: unknown) => {
    reported.calls.push({ error, details });
    return fallback;
  },
}));

const { censusFallback } = await import('./censusFallback');

const source = readFileSync(fileURLToPath(new URL('./stallCensus.ts', import.meta.url).href), 'utf8');

/** Each census read and the operation its failure is reported under. */
const OPERATIONS = [
  'loadCensusFacts.lanes',
  'loadCensusFacts.laneStaffing',
  'loadCensusFacts.failureStreaks',
  'loadCensusFacts.owedRoles',
  'loadCensusFacts.producerSlots',
  'loadFallbackSignals.everRan',
  'loadFallbackSignals.liveRuns',
  'computeStallCensus.deepDiagnosed',
  'getStallCensus.tasks',
];

describe('every stall-census catch reports its failure', () => {
  it('regression: no catch in stallCensus.ts swallows its error', () => {
    // Code lines only: a comment quotes the forbidden `.catch(() => new Map())` to explain why.
    const code = source.split('\n').filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'));
    const catches = code.filter((line) => line.includes('.catch('));
    expect(catches.length).toBe(OPERATIONS.length + 1); // + the lane-authority handler
    // Every one is a reported fallback, or the lane-authority handler that calls reportCaughtError.
    for (const line of catches) expect(line).toMatch(/\.catch\(censusFallback\(|\.catch\(\(error\) => \{/);
  });

  it.each(OPERATIONS)('regression: the %s read falls back through censusFallback under its own operation', (operation) => {
    expect(source).toContain(`'${operation}'`);
    expect(source).toMatch(new RegExp(String.raw`\.catch\(censusFallback\([^\n]*'${operation.replace('.', '\\.')}'`));
  });

  it('regression (L-4): censusFallback.ts exports only the helper — reportCaughtError comes from the reporter itself', async () => {
    expect(Object.keys(await import('./censusFallback'))).toEqual(['censusFallback']);
    expect(source).toMatch(/import \{ reportCaughtError \} from '\.\.\/observability\/caughtErrorReporter';/);
  });

  it('regression: the operation names are distinct', () => {
    expect(new Set(OPERATIONS).size).toBe(OPERATIONS.length);
  });

  it('regression: censusFallback reports the error through reportedFallback with its source, operation and context, then returns the fallback', () => {
    reported.calls.length = 0;
    const err = new Error('boom');
    const fallback: number[] = [];
    expect(censusFallback(fallback, 'loadCensusFacts.lanes', { tenantId: 1 })(err)).toBe(fallback);
    expect(reported.calls).toEqual([{
      error: err,
      details: { source: 'application/manager/stallCensus.ts', operation: 'loadCensusFacts.lanes', context: { tenantId: 1 } },
    }]);
  });
});
