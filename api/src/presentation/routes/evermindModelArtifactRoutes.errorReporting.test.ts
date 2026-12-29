/**
 * The Evermind benchmark and export catches (final review L6): a failure is REPORTED through the caught-error
 * reporter, and the 502 says a fixed sentence with its reference — never the engine's raw message in `detail`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const RAW = 'relation "secret_internal_table" does not exist at /srv/engine.ts:42';

const reporter = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../../application/observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: reporter.reportCaughtError,
}));
vi.mock('../../application/modelArtifacts/publishedEvermind', () => ({
  publishedEvermind: async () => ({ ref: 'models/7/abc', tm: { name: 'Mine' } }),
  cachedEvermindBenchmark: async () => { throw new Error(RAW); },
}));
vi.mock('../../application/llm/evermindRuntime', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/evermindRuntime')>()),
  exportEvermindArtifact: async () => { throw new Error(RAW); },
}));

const { Hono } = await import('hono');
const { registerEvermindArtifactRoutes } = await import('./evermindModelArtifactRoutes');

function app() {
  const a = new Hono<any>();
  a.use('*', async (c, next) => { c.set('tenantId', 7); c.set('role', 'developer'); await next(); });
  registerEvermindArtifactRoutes(a, {} as never);
  return a;
}

beforeEach(() => reporter.reportCaughtError.mockClear());

describe('Evermind benchmark / export failures (L6)', () => {
  it('regression: a failed benchmark is reported and answers 502 without the raw message', async () => {
    const res = await app().request('/mine/benchmark', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ corpus: 'held-out text that is long enough to score' }),
    }, { UPLOADS: {} } as never);
    expect(res.status).toBe(502);
    const body = await res.json() as { error: string; errorId: string };
    expect(JSON.stringify(body)).not.toContain('secret_internal_table');
    expect(body).not.toHaveProperty('detail');
    expect(body.error).toMatch(/^BuilderForce model benchmark failed\. Reference: [0-9a-f]{12}$/);
    expect(reporter.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reporter.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'benchmark', context: { slug: 'mine', errorId: body.errorId } });
  });

  it('regression: a failed export is reported and answers 502 without the raw message', async () => {
    const res = await app().request('/mine/export?format=gguf', {}, { UPLOADS: {} } as never);
    expect(res.status).toBe(502);
    const body = await res.json() as { error: string; errorId: string };
    expect(JSON.stringify(body)).not.toContain('secret_internal_table');
    expect(body).not.toHaveProperty('detail');
    expect(body.error).toMatch(/^BuilderForce model export failed\. Reference: /);
    expect(reporter.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reporter.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'export', context: { slug: 'mine', format: 'gguf' } });
  });
});
