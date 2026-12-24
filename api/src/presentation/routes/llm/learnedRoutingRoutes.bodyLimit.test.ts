/**
 * POST /v1/run-outcome reads at most `MAX_RUN_OUTCOME_BODY_BYTES`: a report that carries a full trace and a full efficiency
 * report fits, and a larger body is refused 413 before it is parsed or recorded.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { MAX_RUN_OUTCOME_BODY_BYTES, MAX_TRACE_SPANS } from '@builderforce/learned-routing';

const mocks = vi.hoisted(() => ({
  accept: vi.fn(async () => undefined),
  access: vi.fn(async () => ({ tenantId: 7 })),
}));

vi.mock('../../../application/runtime/acceptClientRunOutcome', () => ({ acceptClientRunOutcome: mocks.accept }));
vi.mock('../../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('./access', () => ({ accessOrRefusal: mocks.access }));

const { mountLearnedRoutingRoutes } = await import('./learnedRoutingRoutes');

async function post(body: string) {
  const router = new Hono();
  mountLearnedRoutingRoutes(router as never);
  return router.request('http://test.local/v1/run-outcome', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, {});
}

const report = (extra: Record<string, unknown> = {}) =>
  ({ clientRunId: 'canvas:run-1', model: 'minimaxai/minimax-m3', source: 'canvas', terminalStatus: 'completed', steps: 4, ...extra });
const fullTrace = {
  spans: Array.from({ length: MAX_TRACE_SPANS }, (_, step) => ({ stage: 'dispatch', op: 'governance_check', ms: 12, startedAt: 123456, step })),
};

beforeEach(() => mocks.accept.mockClear());

describe('POST /v1/run-outcome — the body limit', () => {
  it('a report carrying a full trace fits the limit and is recorded', async () => {
    const body = JSON.stringify(report({ trace: fullTrace }));
    expect(body.length).toBeLessThan(MAX_RUN_OUTCOME_BODY_BYTES);
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(mocks.accept).toHaveBeenCalledTimes(1);
  });

  it('regression: an oversize body is refused 413 before it is parsed or recorded', async () => {
    const body = JSON.stringify(report({ padding: 'x'.repeat(MAX_RUN_OUTCOME_BODY_BYTES) }));
    const res = await post(body);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ code: 'payload_too_large' });
    expect(mocks.accept).not.toHaveBeenCalled();
  });
});
