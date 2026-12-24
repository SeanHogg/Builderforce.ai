/**
 * `POST /agents/:id/chat` when the model call THROWS: the failure is reported through the
 * caught-error reporter (with a reference id the answer carries), still answers 502, and the
 * caller never reads the provider's raw error text. The same treatment `/agents/validate` got.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HonoEnv } from '../../env';

const RAW = 'upstream 500: api key sk-live-123 rejected by provider at https://internal.example/v1';

const registry = vi.hoisted(() => ({
  findPublicAgent: vi.fn(async () => ({ id: 'agent-1', name: 'Reviewer', title: 'QA', bio: 'b', skills: [], r2_artifact_key: null, mamba_state: null, inference_mode: 'base', tenant_id: 77 })),
  recordAgentInference: vi.fn(async () => undefined),
  countAgentUse: vi.fn(async () => undefined),
}));
vi.mock('../../application/agent/ideAgentRegistry', () => registry);
vi.mock('../../application/agent/agentKnowledge', () => ({ recallAgentKnowledge: async () => '' }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../application/llm/tenantProxy', () => ({
  tenantProxyForPlan: async () => ({ proxy: { complete: async () => { throw new Error(RAW); } } }),
}));
const reporter = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../../application/observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: reporter.reportCaughtError,
}));

const { createIdeAgentInferenceRoutes } = await import('./ideAgentInferenceRoutes');

beforeEach(() => {
  reporter.reportCaughtError.mockClear();
  registry.recordAgentInference.mockClear();
});

function app() {
  const root = new Hono<HonoEnv>();
  root.use('*', async (c, next) => { c.set('tenantId', 77); c.set('userId', 'u1'); c.set('role', 'developer' as never); await next(); });
  root.route('/', createIdeAgentInferenceRoutes());
  return root;
}

describe('POST /agents/:id/chat — a thrown model call', () => {
  it('regression: is reported, answers 502 with a reference, and never returns the raw message', async () => {
    const res = await app().request('/agents/agent-1/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }], stream: false }),
    }, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);

    expect(res.status).toBe(502);
    const body = await res.json() as { error: string; errorId: string };
    expect(JSON.stringify(body)).not.toContain('sk-live-123');
    expect(JSON.stringify(body)).not.toContain('internal.example');
    expect(body.error).toMatch(/^The agent call failed\. Reference: [0-9a-f]{12}$/);
    expect(body.error).toContain(body.errorId);

    expect(reporter.reportCaughtError).toHaveBeenCalledTimes(1);
    const [reported, details] = reporter.reportCaughtError.mock.calls[0]!;
    expect((reported as Error).message).toBe(RAW);
    expect(details).toMatchObject({ operation: 'agentChat', context: { errorId: body.errorId } });
  });

  it('regression: the inference log still records the failure for the agent metrics', async () => {
    await app().request('/agents/agent-1/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }], stream: false }),
    }, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
    expect(registry.recordAgentInference).toHaveBeenCalledWith({}, expect.objectContaining({ status: 'error', errorMessage: RAW }));
  });
});
