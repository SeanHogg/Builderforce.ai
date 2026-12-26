import { describe, expect, it } from 'vitest';
import { isTenantModelRef } from './ref.js';
import { TENANT_SPAN_WITHHELD, tenantModelOwner } from './tenantOwner.js';

const row = (tenantId?: number) => ({
  source: { kind: 'tenant' as const, artifactId: 'a1', files: ['model.gguf'], ...(tenantId !== undefined ? { tenantId } : {}) },
});

describe('tenantModelOwner — may a span name this model to that workspace', () => {
  it('compares the owner a stored manifest names with the workspace', () => {
    expect(tenantModelOwner(row(7), 7)).toBe('own');
    expect(tenantModelOwner(row(7), 8)).toBe('other');
  });

  it('a row of the workspace’s own listing names no owner and is its own', () => {
    expect(tenantModelOwner(row(), 8)).toBe('own');
    expect(tenantModelOwner(row(), undefined)).toBe('own');
  });

  it('is unknown with no workspace to compare with, no row, or a row that is not a tenant’s', () => {
    expect(tenantModelOwner(row(7), undefined)).toBe('unknown');
    expect(tenantModelOwner(undefined, 7)).toBe('unknown');
    expect(tenantModelOwner({ source: { kind: 'webllm', modelId: 'x' } }, 7)).toBe('unknown');
  });

  it('the logged reasons carry no id', () => {
    for (const reason of Object.values(TENANT_SPAN_WITHHELD)) expect(reason).not.toMatch(/\d/);
  });
});

describe('isTenantModelRef', () => {
  it.each(['local/bfi/tenant-a1', 'local/bfi-serve/tenant-a1', 'local/synapse/tenant-a1', 'local/webllm/tenant-a1'])('%s is one', (ref) => {
    expect(isTenantModelRef(ref)).toBe(true);
  });

  it.each(['local/bfi/bonsai-4b', 'local/ollama/tenant-a1', 'claude-sonnet-5-5', undefined])('%s is not', (ref) => {
    expect(isTenantModelRef(ref)).toBe(false);
  });
});
