import { describe, expect, it, vi } from 'vitest';
import type { MiddlewareHandler } from 'hono';
import { fakeDb } from '../../../test/fakeDb';
import { SPAN_ATTRIBUTE_STRING_MAX, SPAN_ATTRIBUTES_MAX_KEYS } from '../../application/telemetry/telemetrySpanRow';

vi.mock('../middleware/callerTenant', () => ({
  resolveCallerTenant: async () => ({ tenantId: 7, agentHostId: null }),
}));
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: (async (c, next) => {
    (c as unknown as { set: (key: string, value: unknown) => void }).set('tenantId', 7);
    await next();
  }) as MiddlewareHandler,
}));

const { createTelemetryRoutes } = await import('./telemetryRoutes');

/** docs/specs/own-model.md §4a: a stage span's metrics ride `attributes` in and out of the span store. */
describe('telemetry spans — attributes round trip', () => {
  it('regression: POST stores attributes and GET returns them', async () => {
    const attributes = { format: 'gguf', files: 1, bytes: 1024, validateMs: 3, digestMs: 2, uploadMs: 9, cached: false };
    const db = fakeDb([
      [], // the insert
      [{ id: 1, tenantId: 7, traceId: 't'.repeat(32), kind: 'own_model.artifact', durationMs: 14, estimatedCostUsd: null, attributes, ts: new Date() }],
    ]);
    const app = createTelemetryRoutes(db as never);

    const post = await app.request('/spans', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'own_model.artifact', traceId: 't'.repeat(32), durationMs: 14, attributes }),
    });
    expect(post.status).toBe(201);
    const [insert] = db.calls;
    expect((insert!.payload as Array<{ attributes: unknown }>)[0]!.attributes).toEqual(attributes);

    const get = await app.request(`/spans?traceId=${'t'.repeat(32)}`);
    const body = await get.json() as { spans: Array<{ attributes: unknown }> };
    expect(body.spans[0]!.attributes).toEqual(attributes);
  });

  it('a span without attributes stores null (every existing client)', async () => {
    const db = fakeDb([[]]);
    const app = createTelemetryRoutes(db as never);
    await app.request('/spans', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'llm.call', durationMs: 5 }),
    });
    expect((db.calls[0]!.payload as Array<{ attributes: unknown }>)[0]!.attributes).toBeNull();
  });

  it('regression: an attribute string longer than SPAN_ATTRIBUTE_STRING_MAX, or too many keys, is refused (400); nothing is stored', async () => {
    const { errorHandler } = await import('../middleware/errorHandler');
    const post = async (attributes: Record<string, unknown>) => {
      const db = fakeDb([[]]);
      const app = createTelemetryRoutes(db as never);
      app.onError(errorHandler as never);
      const res = await app.request('/spans', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'own_model.train', attributes }),
      }, { CORS_ORIGINS: '' });
      return { status: res.status, inserts: db.calls.length };
    };
    const longValue = { note: 'x'.repeat(SPAN_ATTRIBUTE_STRING_MAX + 1) };
    const longKey = { ['k'.repeat(SPAN_ATTRIBUTE_STRING_MAX + 1)]: 1 };
    const tooMany = Object.fromEntries(Array.from({ length: SPAN_ATTRIBUTES_MAX_KEYS + 1 }, (_, i) => [`k${i}`, i]));
    for (const attributes of [longValue, longKey, tooMany]) expect(await post(attributes)).toEqual({ status: 400, inserts: 0 });
    // At the bound is admitted.
    expect(await post({ note: 'x'.repeat(SPAN_ATTRIBUTE_STRING_MAX) })).toEqual({ status: 201, inserts: 1 });
  });
});
