import { describe, expect, it, vi } from 'vitest';
import type { OwnModelSpan } from '@builderforce/model-artifact';
import { beginOwnModelRoute } from './ownModelRouteSpan';
import type { TenantRouteDecision } from '../llm/pickCloudModel';
import type { TenantRoutingRow } from './tenantRoutingRows';

const TRACE = '9'.repeat(32);
const row: TenantRoutingRow = {
  model: 'evermind/models/7/art1',
  vendor: 'evermind',
  tier: 'STANDARD',
  residency: 'cloud',
  roles: ['code'],
  promoted: true,
  slug: 'support',
  artifactId: 'art1',
  traceId: TRACE,
};
const decision = (over: Partial<TenantRouteDecision> = {}): TenantRouteDecision => ({
  role: 'code',
  candidates: [row.model, 'claude-sonnet'],
  chosen: row.model,
  reason: 'tenant_model_ranked_first',
  row,
  ...over,
});

function harness() {
  const written: OwnModelSpan[] = [];
  const deferred: Promise<unknown>[] = [];
  let t = 0;
  const finish = beginOwnModelRoute({
    sink: { write: vi.fn(async (_tenantId: number, span: OwnModelSpan) => void written.push(span)) },
    tenantId: 7,
    defer: (task) => (deferred.push(task), true),
    clock: () => (t += 3),
  });
  return { finish, written, deferred };
}

describe('own_model.route span', () => {
  it('regression: a decision with a tenant candidate writes ONE route span on the artifact trace', async () => {
    const { finish, written, deferred } = harness();
    finish(decision());
    await Promise.all(deferred);
    expect(written).toHaveLength(1);
    const span = written[0]!;
    expect(span.kind).toBe('own_model.route');
    expect(span.traceId).toBe(TRACE);
    expect(span.model).toBe(row.model);
    expect(span.attributes).toMatchObject({
      role: 'code',
      candidates: `${row.model},claude-sonnet`,
      chosen: row.model,
      reason: 'tenant_model_ranked_first',
    });
    expect(span.attributes.decisionMs).toBe(span.durationMs);
    expect(span.attributes.missingMetrics).toBeUndefined();
  });

  it('an outranked tenant model is still recorded, with why', async () => {
    const { finish, written, deferred } = harness();
    finish(decision({ chosen: 'claude-sonnet', reason: 'outranked' }));
    await Promise.all(deferred);
    expect(written[0]!.attributes).toMatchObject({ chosen: 'claude-sonnet', reason: 'outranked' });
  });

  it('caps the candidate list', async () => {
    const { finish, written, deferred } = harness();
    finish(decision({ candidates: Array.from({ length: 30 }, (_, i) => `m${i}`) }));
    await Promise.all(deferred);
    expect(String(written[0]!.attributes.candidates).split(',')).toHaveLength(12);
  });

  it('no tenant candidate: no span', () => {
    const { finish, deferred } = harness();
    finish(undefined);
    expect(deferred).toHaveLength(0);
  });

  it('a row with no trace gets a fresh one', async () => {
    const { finish, written, deferred } = harness();
    finish(decision({ row: { ...row, traceId: null } }));
    await Promise.all(deferred);
    expect(written[0]!.traceId).toMatch(/^[0-9a-f]{32}$/);
  });
});
