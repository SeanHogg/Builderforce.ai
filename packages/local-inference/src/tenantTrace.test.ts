import { describe, expect, it } from 'vitest';
import { randomTraceId, tenantRowTraceId } from './tenantTrace.js';

const tenantRow = (traceId?: string) => ({
  source: { kind: 'tenant' as const, artifactId: 'a1', files: ['model.gguf'], ...(traceId ? { traceId } : {}) },
});

describe('tenantRowTraceId — the trace a tenant row’s span rides', () => {
  it('is the artifact’s own trace when its row carries one', () => {
    expect(tenantRowTraceId(tenantRow('ab'.repeat(16)), () => 'minted')).toBe('ab'.repeat(16));
  });

  it('is a minted one when the row has none, is not a tenant row, or there is no row', () => {
    expect(tenantRowTraceId(tenantRow(), () => 'minted')).toBe('minted');
    expect(tenantRowTraceId({ source: { kind: 'webllm', modelId: 'x' } }, () => 'minted')).toBe('minted');
    expect(tenantRowTraceId(undefined, () => 'minted')).toBe('minted');
  });

  it('mints crypto-random W3C ids by default', () => {
    const a = tenantRowTraceId(undefined);
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(randomTraceId()).not.toBe(randomTraceId());
  });
});
