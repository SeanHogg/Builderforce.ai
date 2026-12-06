/**
 * `/v1/embeddings` goes through the SAME credit gate and usage-row debit as chat and messages:
 * the row carries the call's hold + route, and a failed dispatch gives the hold back.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../../env';

const mocks = vi.hoisted(() => ({
  caps: vi.fn(),
  gate: vi.fn(),
  hold: vi.fn(),
  release: vi.fn(),
  dispatch: vi.fn(),
  logUsage: vi.fn(),
}));

vi.mock('./access', () => ({
  requireTenantAccess: async () => ({
    tenantId: 7, userId: 'u1', effectivePlan: 'pro', premiumOverride: false, isSuperadmin: false,
    tenantUsageOverride: null, tenantApiKeyId: null, agentHostId: null,
  }),
  respondToAccessError: (c: { json: (b: unknown, s: number) => Response }, e: unknown) => c.json({ error: String(e) }, 401),
}));
vi.mock('./gatewayGuards', () => ({
  enforceTokenCaps: (...a: unknown[]) => mocks.caps(...a),
  resolveUsageSurface: () => 'web',
  resolveWorkHints: async () => ({}),
}));
vi.mock('./creditGate', () => ({
  creditGateDeps: () => ({ tag: 'deps' }),
  gateCredits: (...a: unknown[]) => mocks.gate(...a),
  holdCreditsForCall: (...a: unknown[]) => mocks.hold(...a),
  releaseHoldInBackground: (...a: unknown[]) => mocks.release(...a),
}));
vi.mock('../../../application/llm/embeddingVendors', () => ({
  dispatchEmbeddingVendor: (...a: unknown[]) => mocks.dispatch(...a),
  EmbeddingCascadeExhaustedError: class extends Error { attempts: unknown[] = []; },
  embeddingCostMillicents: () => 12,
}));
vi.mock('../../../application/llm/gatewayUsageLog', () => ({ logUsage: (...a: unknown[]) => mocks.logUsage(...a) }));

import { mountEmbeddingsRoutes } from './embeddingsRoutes';
import { EmbeddingCascadeExhaustedError } from '../../../application/llm/embeddingVendors';

const app = new Hono<HonoEnv>();
mountEmbeddingsRoutes(app);
const execCtx = { waitUntil: () => undefined, passThroughOnException: () => undefined };
const post = () =>
  app.request('/v1/embeddings', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'openai/text-embedding-3-small', input: 'hello' }),
  }, { OPENROUTER_API_KEY: 'k' }, execCtx as never);

const policy = { plan: 'pro', balance: 40, unmetered: false, paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false };
const vendorResult = { object: 'list', data: [], model: 'openai/text-embedding-3-small', vendorUsed: 'openrouter', usage: { prompt_tokens: 5, total_tokens: 5 }, raw: null };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.caps.mockResolvedValue({ usageToday: 0, planDailyLimit: 0 });
  mocks.gate.mockResolvedValue({ policy, pinnedByoModel: false, pinnedPaidModel: false });
  mocks.hold.mockResolvedValue({ creditHoldId: 'hold-e' });
});

describe('POST /v1/embeddings — credit gate and debit', () => {
  it('regression: the usage row carries the hold and the route, so the same debit settles an embedding', async () => {
    mocks.dispatch.mockResolvedValue(vendorResult);
    const res = await post();
    expect(res.status).toBe(200);
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({
      useCase: 'embedding', creditHoldId: 'hold-e', creditRoute: { freeRoute: false, unmetered: false },
    });
    expect(mocks.release).not.toHaveBeenCalled();
  });

  it('an embedding is not counted against Auto\'s request window', async () => {
    mocks.dispatch.mockResolvedValue(vendorResult);
    await post();
    expect(mocks.gate.mock.calls[0]![1]).toMatchObject({ pinnedModel: '', consultAutoWindow: false });
  });

  it('regression: a failed dispatch gives the hold back', async () => {
    const exhausted = new EmbeddingCascadeExhaustedError('all down');
    mocks.dispatch.mockRejectedValue(exhausted);
    const res = await post();
    expect(res.status).toBe(502);
    expect(mocks.release).toHaveBeenCalledTimes(1);
    expect(mocks.release.mock.calls[0]![2]).toBe('hold-e');
    expect(mocks.logUsage).not.toHaveBeenCalled();
  });

  it('a credit refusal stops before any vendor call', async () => {
    const blocked = new Response(JSON.stringify({ code: 'ai_credits_exhausted' }), { status: 402 });
    mocks.gate.mockResolvedValue({ blocked });
    const res = await post();
    expect(res.status).toBe(402);
    expect(mocks.dispatch).not.toHaveBeenCalled();
    expect(mocks.hold).not.toHaveBeenCalled();
  });

  it('an uncoverable hold is the 402 and nothing is dispatched', async () => {
    mocks.hold.mockResolvedValue({ blocked: new Response('{}', { status: 402 }) });
    expect((await post()).status).toBe(402);
    expect(mocks.dispatch).not.toHaveBeenCalled();
  });

  it('an Auto-only caller (Free / zero credits) is stamped as a free route, so the debit charges nothing', async () => {
    mocks.gate.mockResolvedValue({ policy: { ...policy, plan: 'free', paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true }, pinnedByoModel: false, pinnedPaidModel: false });
    mocks.hold.mockResolvedValue({ creditHoldId: null });
    mocks.dispatch.mockResolvedValue(vendorResult);
    await post();
    expect(mocks.logUsage.mock.calls[0]![2]).toMatchObject({ creditHoldId: null, creditRoute: { freeRoute: true } });
  });
});
