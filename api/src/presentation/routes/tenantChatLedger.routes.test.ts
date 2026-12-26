/**
 * The two IDE chat doors — a workforce agent's chat and the in-IDE assistant — write their spend to
 * the usage ledger: ONE `llm_usage_log` row per answered turn, with the CALLER's tenant and user,
 * through the gateway's own writer. A turn that spent nothing writes none, and a ledger that
 * cannot be written is reported without touching the answer.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';
import type { HonoEnv } from '../../env';
import { llmUsageLog } from '../../infrastructure/database/schema';

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  failInsert: false,
  autoOnly: true,
  complete: vi.fn(),
  debit: vi.fn(async (..._args: unknown[]) => undefined),
  report: vi.fn(),
  usageTable: undefined as unknown,
}));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => {
  const db = {
    insert: (table: unknown) => ({
      values: (row: Record<string, unknown>) => {
        const isUsage = table === h.usageTable;
        if (isUsage && !h.failInsert) h.rows.push(row);
        const written = isUsage && h.failInsert ? Promise.reject(new Error('ledger down')) : Promise.resolve([{ id: h.rows.length }]);
        return Object.assign(written, { returning: () => written });
      },
    }),
  };
  return {
    ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
    buildDatabase: () => db,
    buildTransactionalDatabase: () => db,
  };
});
vi.mock('../../application/llm/catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/catalogView')>()),
  loadPriceBook: async () => priceBookFromPrices([]),
}));
vi.mock('../../application/credits/usageCreditDebit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/credits/usageCreditDebit')>()),
  debitUsageRow: h.debit,
}));
vi.mock('../../application/observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/observability/caughtErrorReporter')>()),
  reportCaughtError: h.report,
}));
vi.mock('../../application/operations/triggerOperation', () => ({ triggerOperation: async () => undefined }));
vi.mock('../../application/llm/tenantProxy', () => ({
  tenantProxyForPlan: async () => ({ proxy: { complete: h.complete }, plan: { autoOnly: h.autoOnly } }),
}));
vi.mock('../../application/agent/ideAgentRegistry', () => ({
  // The agent belongs to ANOTHER workspace (77): the spend is still the caller's (5).
  findPublicAgent: async () => ({ id: 'agent-1', name: 'R', title: 'QA', bio: 'b', skills: [], r2_artifact_key: null, mamba_state: null, inference_mode: 'base', tenant_id: 77 }),
  recordAgentInference: async () => undefined,
  countAgentUse: async () => undefined,
}));
vi.mock('../../application/agent/agentKnowledge', () => ({ recallAgentKnowledge: async () => '' }));
vi.mock('../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (_c: unknown, next: () => Promise<void>) => { await next(); },
}));

const { createIdeAgentInferenceRoutes } = await import('./ideAgentInferenceRoutes');
const { createIdeAiRoutes } = await import('./ideAiRoutes');

const USAGE = { promptTokens: 12, completionTokens: 8, totalTokens: 20 };
const SSE = [
  'data: {"choices":[{"delta":{"content":"hello"}}]}',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":8,"total_tokens":20}}',
  'data: [DONE]',
  '',
].join('\n\n');

const answer = (response: Response, extra: Record<string, unknown> = {}) => ({
  response, resolvedModel: 'vendor/model-x', resolvedVendor: 'openrouter', retries: 0, failovers: [], outcome: 'success', byoFunded: false, ...extra,
});
const whole = (extra: Record<string, unknown> = {}) => answer(new Response('{"ok":true}'), { usage: USAGE, ...extra });
const stream = () => answer(new Response(SSE, { headers: { 'content-type': 'text/event-stream' } }));

/** POST as user `u-viewer` of workspace 5, read the whole answer, then let the background work finish. */
async function post(path: string, body: unknown, machine = false) {
  const waits: Promise<unknown>[] = [];
  const root = new Hono<HonoEnv>();
  root.use('*', async (c, next) => {
    c.set('tenantId', 5);
    c.set('userId', machine ? 'agentHost:9' : 'u-viewer');
    c.set('role', 'viewer' as never);
    if (machine) c.set('machineActor', { agentHostId: 9 } as never);
    await next();
  });
  root.route('/ide', createIdeAgentInferenceRoutes());
  root.route('/ai', createIdeAiRoutes({ getProject: async () => ({}) } as never));
  const res = await root.request(path, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: (p: Promise<unknown>) => { waits.push(p); }, passThroughOnException: () => {} } as never);
  const text = await res.text();
  await Promise.all(waits);
  return { status: res.status, text };
}

const messages = [{ role: 'user', content: 'hi' }];
const ledgerFailures = () => h.report.mock.calls.filter(([, where]) => (where as { operation?: string }).operation === 'recordUsageRow');

beforeEach(() => {
  h.rows.length = 0;
  h.failInsert = false;
  h.autoOnly = true;
  h.usageTable = llmUsageLog;
  h.complete.mockReset();
  h.debit.mockClear();
  h.report.mockClear();
});

describe('agent chat — the usage ledger', () => {
  it('regression: one whole answer writes exactly one row, for the CALLER\'s tenant and user', async () => {
    h.complete.mockResolvedValue(whole());
    expect((await post('/ide/agents/agent-1/chat', { messages, stream: false })).status).toBe(200);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({
      tenantId: 5, userId: 'u-viewer', cloudAgentRef: 'agent-1', model: 'vendor/model-x', useCase: 'workforce_agent_chat',
      promptTokens: 12, completionTokens: 8, totalTokens: 20, streamed: false, byo: false,
    });
  });

  it('regression: one streamed answer writes exactly one row, and the stream is untouched', async () => {
    h.complete.mockResolvedValue(stream());
    const { text } = await post('/ide/agents/agent-1/chat', { messages });
    expect(text).toBe(SSE);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ tenantId: 5, userId: 'u-viewer', cloudAgentRef: 'agent-1', totalTokens: 20, streamed: true });
  });

  it('regression: the debit is told the route, so an Auto (free) turn is charged nothing — as on the gateway', async () => {
    h.complete.mockResolvedValue(whole());
    await post('/ide/agents/agent-1/chat', { messages, stream: false });
    expect(h.debit).toHaveBeenCalledTimes(1);
    expect(h.debit.mock.calls[0]![3]).toMatchObject({ tenantId: 5, creditRoute: { freeRoute: true, unmetered: false } });
  });

  it('regression: a paid platform model uses the metered credit route', async () => {
    h.autoOnly = false;
    h.complete.mockResolvedValue(whole());
    await post('/ide/agents/agent-1/chat', { messages, stream: false });
    expect(h.rows).toHaveLength(1);
    expect(h.debit.mock.calls[0]![3]).toMatchObject({ creditRoute: { freeRoute: false } });
  });

  it.each([
    { byoFunded: true, resolvedVendor: 'anthropic' },
    { resolvedModel: 'local/bfi/custom-file' },
    { resolvedVendor: 'ollama-local' },
  ])('regression: external or local funding skips the ledger on both routes %j', async (funding) => {
    h.autoOnly = false;
    h.complete.mockResolvedValueOnce(whole(funding)).mockResolvedValueOnce({ ...stream(), ...funding });
    expect((await post('/ide/agents/agent-1/chat', { messages, stream: false })).status).toBe(200);
    expect((await post('/ai/chat', { messages })).text).toBe(SSE);
    expect(h.rows).toHaveLength(0);
    expect(h.debit).not.toHaveBeenCalled();
  });


  it('a machine caller is recorded with no user, as on a gateway row', async () => {
    h.complete.mockResolvedValue(whole());
    await post('/ide/agents/agent-1/chat', { messages, stream: false }, true);
    expect(h.rows[0]).toMatchObject({ tenantId: 5, userId: null });
  });

  it('a failed answer and a thrown call spent nothing and write no row', async () => {
    h.complete.mockResolvedValueOnce(answer(new Response('{"error":"x"}', { status: 502 }), { usage: undefined }));
    await post('/ide/agents/agent-1/chat', { messages, stream: false });
    h.complete.mockRejectedValueOnce(new Error('down'));
    expect((await post('/ide/agents/agent-1/chat', { messages })).status).toBe(502);
    expect(h.rows).toHaveLength(0);
  });

  it('regression: a ledger write that fails is reported and never fails the answer', async () => {
    h.failInsert = true;
    h.complete.mockResolvedValue(whole());
    const { status, text } = await post('/ide/agents/agent-1/chat', { messages, stream: false });
    expect(status).toBe(200);
    expect(text).toBe('{"ok":true}');
    expect(ledgerFailures()).toHaveLength(1);
  });
});

describe('/api/ai/chat — the usage ledger', () => {
  it('regression: one IDE assistant turn writes exactly one row, for the caller\'s tenant, user and project', async () => {
    h.complete.mockResolvedValue(stream());
    const { text } = await post('/ai/chat', { messages, projectId: 42 });
    expect(text).toBe(SSE);
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0]).toMatchObject({ tenantId: 5, userId: 'u-viewer', projectId: 42, useCase: 'ide_chat', totalTokens: 20, streamed: true, cloudAgentRef: null });
  });
});
it.each(['/ide/agents/agent-1/chat', '/ai/chat'])('regression: %s requests provider usage for a stream', async (path) => {
  h.complete.mockResolvedValue(stream());
  await post(path, { messages });
  expect(h.complete.mock.calls[0]?.[0]).toMatchObject({ stream: true, stream_options: { include_usage: true } });
});
