import { describe, expect, it } from 'vitest';
import { computeBrainDiagnostics, formatBrainDiagnostics, type BrainTraceEvent } from './brainTriage';
import type { BrainMessage } from './types';
import { clientBuildStaleInTrace, clientBuildStaleVerdict } from './clientBuildStaleCause';
import { decideLikelyCause, type VerdictSignals } from './brainVerdict';

/** The exact error from the user's Canvas report (2026-12-22). */
const CHUNK_ERROR = 'ChunkLoadError: Loading chunk 53615 failed.\n(error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)';

const messages = [{ id: 1, role: 'user', content: 'build a website about christmas', metadata: null, seq: 1, createdAt: '2026-12-22T16:59:47.606Z' }] as BrainMessage[];

const tool = (ts: string, label: string): BrainTraceEvent => ({ ts, category: 'tool', label, result: 'ok' });
const failedCompletion = (ts: string, step: number, result: string): BrainTraceEvent => ({ ts, category: 'error', label: 'llm.complete', args: { model: 'default', step }, result, isError: true });
const completion = (ts: string, step: number): BrainTraceEvent => ({ ts, category: 'llm', label: 'llm.complete', args: { model: 'm', step }, finishReason: 'stop' });

const trace: BrainTraceEvent[] = [
  tool('2026-12-22T17:00:34.106Z', 'run.pipeline_route'),
  tool('2026-12-22T17:00:34.107Z', 'tools.selected'),
  failedCompletion('2026-12-22T17:00:34.107Z', 0, CHUNK_ERROR),
  { ts: '2026-12-22T17:00:34.584Z', category: 'error', label: 'canvas.turn', result: 'Loading chunk 53615 failed.\n(error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)', isError: true },
];

describe('client-build-stale cause', () => {
  it('regression: a ChunkLoadError on the model request is CLIENT BUILD OUT OF DATE, not PROVIDER FAILURE', () => {
    const d = computeBrainDiagnostics(trace, undefined, messages);
    expect(d.likelyCause).toBe('client-build-stale');
    const text = formatBrainDiagnostics(d).join('\n');
    expect(text).toContain('Likely cause: CLIENT BUILD OUT OF DATE — reload the page.');
    expect(text).toContain('Loading chunk 53615 failed.');
    expect(text).not.toContain('Likely cause: PROVIDER FAILURE');
    expect(text).not.toContain('No failover to another model was tried');
  });

  it('regression: a chunk error early in the run that then failed on the PROVIDER is provider-failure', () => {
    const events = [
      failedCompletion('2026-12-22T17:00:01Z', 0, CHUNK_ERROR),
      failedCompletion('2026-12-22T17:00:02Z', 1, 'StreamInterruptedError: stream ended'),
    ];
    expect(clientBuildStaleInTrace(events, messages)).toBeNull();
    expect(computeBrainDiagnostics(events, undefined, messages).likelyCause).toBe('provider-failure');
  });

  it('regression: a chunk error the run recovered from (a later completion succeeded) is not client-build-stale', () => {
    const events = [
      failedCompletion('2026-12-22T17:00:01Z', 0, CHUNK_ERROR),
      completion('2026-12-22T17:00:02Z', 1),
    ];
    expect(clientBuildStaleInTrace(events, messages)).toBeNull();
    expect(computeBrainDiagnostics(events, undefined, messages).likelyCause).not.toBe('client-build-stale');
  });

  it('reads the terminal failure only, and returns null when it is not a chunk load', () => {
    expect(clientBuildStaleInTrace(trace, messages)).toContain('Loading chunk 53615 failed.');
    const provider = [failedCompletion('2026-12-22T17:00:00Z', 0, 'StreamInterruptedError: stream ended')];
    expect(clientBuildStaleInTrace(provider, messages)).toBeNull();
    expect(computeBrainDiagnostics(provider, undefined, messages).likelyCause).toBe('provider-failure');
  });

  it('outranks provider-failure in the verdict order, and the sentence names the remedy', () => {
    const base = { running: false, memoryOnlyRun: false, providerFailure: true, noToolsAdvertised: false, narratedUnadvertised: false, announcedUnmadeToolCall: false, answeredInProse: false, noProgress: false, contextSignal: false, degradationSignal: false, unresolvedAppFailures: 0, workFiledNotStaffed: false, healthy: false } satisfies VerdictSignals;
    expect(decideLikelyCause(base)).toBe('provider-failure');
    expect(decideLikelyCause({ ...base, clientBuildStale: true })).toBe('client-build-stale');
    expect(clientBuildStaleVerdict(null)).toContain('reload the page');
  });
});
