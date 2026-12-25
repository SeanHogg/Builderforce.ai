/**
 * The role gates on the agent inference routes: chatting with an agent and validating a candidate
 * model both spend model calls, so both are Developer actions — a Viewer is refused with the
 * shared role refusal before any model call.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HonoEnv } from '../../env';

const registry = vi.hoisted(() => ({
  findPublicAgent: vi.fn(async () => ({ id: 'agent-1', name: 'Reviewer', title: 'QA', bio: 'b', skills: [], r2_artifact_key: null, mamba_state: null, inference_mode: 'base', tenant_id: 77 })),
  recordAgentInference: vi.fn(async () => undefined),
  countAgentUse: vi.fn(async () => undefined),
}));
vi.mock('../../application/agent/ideAgentRegistry', () => registry);
vi.mock('../../application/agent/agentKnowledge', () => ({ recallAgentKnowledge: async () => '' }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
const models = vi.hoisted(() => ({
  chatComplete: vi.fn(async () => ({ response: new Response('{"ok":true}') })),
  validateComplete: vi.fn(async () => ({ response: new Response('{}') })),
}));
vi.mock('../../application/llm/tenantProxy', () => ({
  tenantProxyForPlan: async () => ({ proxy: { complete: models.chatComplete } }),
}));
// The trace write is the shared tee's concern (and needs a database); a non-streamed turn has no stream to tee.
vi.mock('../../application/llm/traceLogger', () => ({ logStreamedTrace: () => null }));
vi.mock('../../application/llm/LlmProxyService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/LlmProxyService')>()),
  ideProxy: () => ({ complete: models.validateComplete }),
}));

const { createIdeAgentInferenceRoutes } = await import('./ideAgentInferenceRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

beforeEach(() => {
  models.chatComplete.mockClear();
  models.validateComplete.mockClear();
});

function appAs(role: string) {
  const root = new Hono<HonoEnv>();
  root.use('*', async (c, next) => { c.set('tenantId', 77); c.set('userId', 'u1'); c.set('role', role as never); await next(); });
  root.route('/', createIdeAgentInferenceRoutes());
  root.onError(errorHandler as never);
  return root;
}

const post = (role: string, path: string, body: unknown) => appAs(role).request(path, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
}, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);

describe('agent inference role gates', () => {
  const chat = { messages: [{ role: 'user', content: 'hi' }], stream: false };

  it('regression: a Viewer chatting with an agent gets the role refusal (developer), and no model call', async () => {
    const res = await post('viewer', '/agents/agent-1/chat', chat);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'role_required', details: { requiredRole: 'developer' } });
    expect(models.chatComplete).not.toHaveBeenCalled();
  });

  it('a Developer can chat with an agent — the model is called', async () => {
    const res = await post('developer', '/agents/agent-1/chat', chat);
    expect(res.status).toBe(200);
    expect(models.chatComplete).toHaveBeenCalledTimes(1);
  });

  it('regression: a Viewer validating a candidate gets the role refusal (developer), and no model call', async () => {
    const res = await post('viewer', '/agents/validate', { name: 'Bot', base_model: 'base' });
    expect(res.status).toBe(403);
    const body = await res.json() as { error: string; code: string; details: { requiredRole: string } };
    expect(body.code).toBe('role_required');
    expect(body.details).toEqual({ requiredRole: 'developer' });
    expect(typeof body.error).toBe('string');
    expect(models.validateComplete).not.toHaveBeenCalled();
  });
});
