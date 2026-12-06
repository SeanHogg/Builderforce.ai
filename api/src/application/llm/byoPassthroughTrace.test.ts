import { describe, expect, it } from 'vitest';
import { byoPassthroughTraceResult } from './byoPassthroughTrace';

describe('byoPassthroughTraceResult', () => {
  it('describes a 2xx passthrough as one successful dispatch on the named vendor', () => {
    expect(byoPassthroughTraceResult({ model: 'claude-x', vendor: 'anthropic', status: 200, startedAt: 1000 }, 1250)).toEqual({
      response: { status: 200 }, resolvedModel: 'claude-x', resolvedVendor: 'anthropic', status: 200, outcome: 'success',
      classification: null, attempts: [{ model: 'claude-x', vendor: 'anthropic', status: 200 }],
      retries: 0, schemaRetries: 0, durationMs: 250, candidateChain: ['claude-x'],
    });
  });

  it('marks a 4xx/5xx as an upstream error and never reports a negative duration', () => {
    const r = byoPassthroughTraceResult({ model: 'm', vendor: 'anthropic', status: 529, startedAt: 2000 }, 1000);
    expect(r.outcome).toBe('upstream_error');
    expect(r.durationMs).toBe(0);
  });
});
