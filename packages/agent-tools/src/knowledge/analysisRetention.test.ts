import { describe, expect, it } from 'vitest';
import type { CodeAnalysisSnapshot } from '../codeAnalysis.js';
import { analysisKeep, DETERMINISTIC_RETAIN_MS, FAILED_RETAIN_MS, isTransientToolFailure, UNIDENTIFIED_RETAIN_MS } from './analysisRetention.js';

const snapshot = (...tools: Array<Record<string, unknown>>): CodeAnalysisSnapshot =>
  ({ version: 1, id: 's', capturedAt: '', source: { branch: 'main', commit: 'a', dirty: false }, tools }) as unknown as CodeAnalysisSnapshot;
const complete = { name: 'knip', version: '1', status: 'complete' };

describe('isTransientToolFailure', () => {
  it.each(['command timed out after 180000ms', 'ETIMEDOUT', 'The operation was aborted', 'run cancelled', 'ECONNRESET', 'fetch failed', 'getaddrinfo ENOTFOUND registry.npmjs.org'])(
    'treats "%s" as the moment\'s failure', (error) => {
      expect(isTransientToolFailure({ status: 'failed', error })).toBe(true);
    });

  it.each(['3 imports could not be resolved; graph coverage is incomplete.', 'No JSON report in analyzer output', 'Invalid dependency report'])(
    'treats "%s" as the tree\'s own', (error) => {
      expect(isTransientToolFailure({ status: 'failed', error })).toBe(false);
    });

  it('never calls a tool that did not fail transient, whatever its text says', () => {
    expect(isTransientToolFailure({ status: 'complete', error: 'timeout' })).toBe(false);
    expect(isTransientToolFailure({ status: 'not_measured' })).toBe(false);
  });
});

describe('analysisKeep', () => {
  it('keeps nothing without a snapshot, and a healthy one for its key', () => {
    expect(analysisKeep(null)).toBe(false);
    expect(analysisKeep(snapshot(complete))).toBe(true);
  });

  it('regression: a partial analysis whose failure is the tree\'s own is kept long, not for the short retain', () => {
    const keep = analysisKeep(snapshot(complete, { name: 'jscpd', version: '1', status: 'failed', error: '2 imports could not be resolved' }));
    expect(keep).toBe(DETERMINISTIC_RETAIN_MS);
    expect(DETERMINISTIC_RETAIN_MS).toBeGreaterThan(FAILED_RETAIN_MS);
  });

  it('regression: a timed-out tool keeps the short retain', () => {
    expect(analysisKeep(snapshot(complete, { name: 'knip', version: '1', status: 'failed', error: 'command timed out' }))).toBe(FAILED_RETAIN_MS);
  });

  it('one transient failure among deterministic ones still earns the short retain', () => {
    const keep = analysisKeep(snapshot(
      { name: 'jscpd', version: '1', status: 'failed', error: 'No JSON report' },
      { name: 'knip', version: '1', status: 'failed', error: 'ETIMEDOUT' },
    ));
    expect(keep).toBe(FAILED_RETAIN_MS);
  });

  it('a tool that was not measured is the environment\'s verdict: kept long', () => {
    expect(analysisKeep(snapshot({ name: 'knip', version: '1', status: 'not_measured', reason: 'analyzer-unavailable' }))).toBe(DETERMINISTIC_RETAIN_MS);
  });

  it('a tree git cannot identify is kept only briefly, healthy or not', () => {
    expect(analysisKeep(snapshot(complete), { identified: false })).toBe(UNIDENTIFIED_RETAIN_MS);
    expect(analysisKeep(snapshot({ name: 'knip', version: '1', status: 'failed', error: 'x' }), { identified: false })).toBe(UNIDENTIFIED_RETAIN_MS);
    expect(analysisKeep(snapshot({ name: 'knip', version: '1', status: 'failed', error: 'timeout' }), { identified: false })).toBe(UNIDENTIFIED_RETAIN_MS);
  });
});
