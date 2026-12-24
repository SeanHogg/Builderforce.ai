/**
 * `POST /agents/validate` when the model call THROWS (final review L6): the failure is reported through the
 * caught-error reporter, and the answer stays a validation result (200, ok:false) carrying a fixed sentence
 * and its reference — never the provider's raw error text.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const RAW = 'upstream 500: api key sk-live-123 rejected by provider at https://internal.example/v1';

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 77); c.set('userId', 'u1'); c.set('role', 'developer'); await next(); },
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
vi.mock('../../application/llm/LlmProxyService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/LlmProxyService')>()),
  ideProxy: () => ({ complete: async () => { throw new Error(RAW); } }),
}));
const reporter = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../../application/observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: reporter.reportCaughtError,
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

beforeEach(() => reporter.reportCaughtError.mockClear());

describe('POST /agents/validate — a thrown model call (L6)', () => {
  it('regression: is reported, answers ok:false with a reference, and never returns the raw message', async () => {
    const router = createIdeRoutes();
    router.onError(errorHandler as never);
    const res = await router.request('/agents/validate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Reviewer', base_model: 'evermind-small' }),
    }, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);

    expect(res.status).toBe(200);
    const body = await res.json() as { error: string; errorId: string };
    expect(JSON.stringify(body)).not.toContain('sk-live-123');
    expect(JSON.stringify(body)).not.toContain('internal.example');
    expect(body).toMatchObject({ ok: false, error: expect.stringMatching(/^The validation call failed\. Reference: [0-9a-f]{12}$/) });
    expect(reporter.reportCaughtError).toHaveBeenCalledTimes(1);
    const [reported, details] = reporter.reportCaughtError.mock.calls[0]!;
    expect((reported as Error).message).toBe(RAW);
    expect(details).toMatchObject({ operation: 'validateAgent', context: { errorId: body.errorId } });
  });
});
