import { describe, expect, it, vi } from 'vitest';
import type { OwnModelSpan } from '@builderforce/model-artifact';
import { isTenantEvermindRef } from './artifactLayout';
import { CLOUD_SERVE_HOST, ownModelRefScope, type FindArtifactByPrefix } from './ownModelRefScope';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const TRACE = 'e'.repeat(32);

function sink() {
  const written: Array<{ tenantId: number; span: OwnModelSpan }> = [];
  return { written, write: vi.fn(async (tenantId: number, span: OwnModelSpan) => void written.push({ tenantId, span })) };
}

describe('isTenantEvermindRef — the tenant-keyed layouts', () => {
  it('regression: a project Evermind version of the tenant is owned; another tenant is not', () => {
    expect(isTenantEvermindRef(7, 'evermind/project/7/p1/v3')).toBe(true);
    expect(isTenantEvermindRef(7, 'evermind/project/8/p1/v3')).toBe(false);
  });

  it('regression: a ref that walks out of its folder is never owned', () => {
    expect(isTenantEvermindRef(7, 'models/7/../8/abc')).toBe(false);
    expect(isTenantEvermindRef(7, 'evermind-models/7/./u')).toBe(false);
    expect(isTenantEvermindRef(7, 'models/7//abc')).toBe(false);
  });
});

describe('ownModelRefScope.owns', () => {
  it('regression: the own tenant prefix is owned', async () => {
    expect(await ownModelRefScope({ tenantId: 7 }).owns('models/7/art1')).toBe(true);
  });

  it('regression: another tenant prefix is refused', async () => {
    const findByPrefix = vi.fn<FindArtifactByPrefix>(async () => null);
    expect(await ownModelRefScope({ tenantId: 7, findByPrefix }).owns('models/8/art1')).toBe(false);
  });

  it('regression: a legacy published ref of the own tenant is owned', async () => {
    expect(await ownModelRefScope({ tenantId: 7 }).owns('evermind-models/7/u1')).toBe(true);
  });

  it('a legacy prefix with no tenant id is owned only when model_artifacts holds it for the caller', async () => {
    const findByPrefix = vi.fn<FindArtifactByPrefix>(async (tenantId, prefix) => (tenantId === 7 && prefix === 'ide/agent-1' ? { traceId: null } : null));
    const scope = ownModelRefScope({ tenantId: 7, findByPrefix });
    expect(await scope.owns('ide/agent-1')).toBe(true);
    expect(await scope.owns('ide/agent-2')).toBe(false);
    expect(findByPrefix).toHaveBeenCalledWith(7, 'ide/agent-1');
  });

  it('a traversal ref never reaches the lookup', async () => {
    const findByPrefix = vi.fn<FindArtifactByPrefix>(async () => ({ traceId: null }));
    expect(await ownModelRefScope({ tenantId: 7, findByPrefix }).owns('ide/../models/8/x')).toBe(false);
    expect(findByPrefix).not.toHaveBeenCalled();
  });

  it('a tenant-less caller owns nothing', async () => {
    expect(await ownModelRefScope({ tenantId: null }).owns('models/7/art1')).toBe(false);
  });

  it('without a lookup, a non-layout prefix is refused', async () => {
    expect(await ownModelRefScope({ tenantId: 7 }).owns('ide/agent-1')).toBe(false);
  });
});

describe('ownModelRefScope.beginServe', () => {
  it('regression: the serve span carries the artifact trace and the cloud host, written through defer', async () => {
    const spans = sink();
    const deferred: Promise<unknown>[] = [];
    let t = 0;
    const scope = ownModelRefScope({
      tenantId: 7,
      findByPrefix: async () => ({ traceId: TRACE }),
      spans,
      defer: (task) => (deferred.push(task), true),
      clock: () => (t += 50),
    });
    const finish = scope.beginServe!('models/7/art1', 'evermind/models/7/art1');
    finish({ engine: 'evermind-cloud', loadMs: 10, firstTokenMs: 40, decodeTokensPerSec: 25, cacheHit: false, outputTokens: 12 });
    expect(deferred).toHaveLength(1);
    await Promise.all(deferred);
    expect(spans.written).toHaveLength(1);
    const { tenantId, span } = spans.written[0]!;
    expect(tenantId).toBe(7);
    expect(span.kind).toBe('own_model.serve');
    expect(span.traceId).toBe(TRACE);
    expect(span.model).toBe('evermind/models/7/art1');
    expect(span.outputTokens).toBe(12);
    expect(span.attributes).toMatchObject({ host: CLOUD_SERVE_HOST, engine: 'evermind-cloud', loadMs: 10, firstTokenMs: 40, decodeTokensPerSec: 25, cacheHit: false });
    expect(span.attributes.outputTokens).toBeUndefined();
  });

  it('a failed serve still writes its span with the error', async () => {
    const spans = sink();
    const deferred: Promise<unknown>[] = [];
    const scope = ownModelRefScope({ tenantId: 7, spans, defer: (task) => (deferred.push(task), true) });
    scope.beginServe!('models/7/art1', 'm')({ engine: 'evermind-cloud' }, new Error('load failed'));
    await Promise.all(deferred);
    expect(spans.written[0]!.span.error).toBe('load failed');
    expect(String(spans.written[0]!.span.attributes.missingMetrics)).toContain('firstTokenMs');
  });

  it('a failed trace lookup still writes the span, on a fresh trace', async () => {
    const spans = sink();
    const deferred: Promise<unknown>[] = [];
    const scope = ownModelRefScope({
      tenantId: 7,
      findByPrefix: async () => {
        throw new Error('db down');
      },
      spans,
      defer: (task) => (deferred.push(task), true),
    });
    scope.beginServe!('models/7/art1', 'm')({ engine: 'evermind-cloud' });
    await Promise.all(deferred);
    expect(spans.written[0]!.span.traceId).toMatch(/^[0-9a-f]{32}$/);
  });

  it('no sink or no tenant: nothing is written', () => {
    const defer = vi.fn(() => true);
    ownModelRefScope({ tenantId: null, spans: sink(), defer }).beginServe!('r', 'm')({ engine: 'x' });
    ownModelRefScope({ tenantId: 7, defer }).beginServe!('r', 'm')({ engine: 'x' });
    expect(defer).not.toHaveBeenCalled();
  });
});
