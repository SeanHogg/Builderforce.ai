/**
 * The cloud model port sends the sampling the model policy decided (pipeline-bench D4): `request.sampling`, never a value it
 * reads off the host's generation params itself. The operator's params reach the turn through `RunPolicy.sampling`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  record: vi.fn(async (..._a: unknown[]) => ({ ok: true, content: 'hi', toolCalls: [], resolvedModel: 'm-served' }) as Record<string, unknown>),
}));
vi.mock('./cloudAgent/cloudLlmTurn', () => ({ recordCloudLlmTurn: h.record }));
vi.mock('../llm/vendors/registry', () => ({ catalogEntry: () => null }));

import { cloudModelPort } from './cloudAdapterModel';

function build() {
  const complete = vi.fn(async (..._a: unknown[]) => ({ response: { status: 200 }, usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 } }));
  const cost = { beforeTurn: vi.fn(async () => null), recordTurn: vi.fn(async () => undefined), turnFields: vi.fn(() => ({})) };
  const port = cloudModelPort({
    env: {} as never, db: {} as never, proxy: { complete } as never,
    run: { tenantId: 1, projectId: 2, taskId: 3, executionId: 4, meterExecutionId: 4 },
    routing: { effectivePlan: 'free', premiumOverride: false } as never,
    runRole: 'code', pickedModel: 'seed', genParams: {}, cost: cost as never,
    declaredLimits: undefined, footprint: () => ({ files: 0, repositories: 0 }), fallbackSurface: null, startStep: 1,
  });
  return { port, complete };
}

const messages = [{ role: 'user' as const, content: 'U' }];

beforeEach(() => vi.clearAllMocks());

describe('cloudModelPort sampling', () => {
  it('regression: the cloud model port sends request.sampling as temperature and top_p', async () => {
    const { port, complete } = build();
    await port.complete({ messages, role: 'plan', sampling: { temperature: 0, topP: 0.9 } });
    expect(complete.mock.calls[0]?.[0]).toMatchObject({ temperature: 0, top_p: 0.9 });
  });

  it('sends no sampling of its own when the request carries none', async () => {
    const { port, complete } = build();
    await port.complete({ messages, role: 'code' });
    expect(complete.mock.calls[0]?.[0]).not.toHaveProperty('temperature');
    expect(complete.mock.calls[0]?.[0]).not.toHaveProperty('top_p');
  });
});
