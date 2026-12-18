import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  plan: vi.fn(),
  ensureQuietly: vi.fn(async () => {}),
  reported: vi.fn(),
  store: null as unknown,
}));

vi.mock('./service', () => ({ planServerConversion: h.plan, canvasStore: () => h.store }));
vi.mock('./collections', () => ({ ensureConversionCollectionsQuietly: h.ensureQuietly }));
vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: h.reported }));

import { agentHandlerFate, applyPlan, type ConversionHandlerStore } from './apply';
import { documentHash } from './documentHash';
import { syncServerConversionOnPublish, takeOutdatedAgentHandlersOffline } from './publishSync';
import type { ClassifiedRoute, HandlerSourceBlock, NeedsAgentReason } from './types';

const sample = { method: 'GET', path: '/todos', query: {}, body: {} };

const needsAgent = (name: string, bodyHash: string, reason: NeedsAgentReason): ClassifiedRoute => ({
  method: 'GET', path: `/api/${name}`, params: [], file: 'server.ts', line: 3, bodyHash, snippet: '',
  outcome: { status: 'needsAgent', handlerName: name, reason, sample },
} as ClassifiedRoute);

/** An approved agent handler, as conversion stores it. */
async function agentDoc(name: string, source: Omit<HandlerSourceBlock, 'docHash' | 'by' | 'file' | 'line'>): Promise<Record<string, unknown>> {
  const content = { name, route: `/${name}`, method: 'GET', verify: 'none', steps: [], respond: { kind: 'empty' } };
  return { ...content, source: { file: 'server.ts', line: 3, by: 'agent', ...source, docHash: await documentHash(content) } };
}

function store(existing: Record<string, Record<string, unknown>>) {
  const docs = new Map(Object.entries(existing));
  const port: ConversionHandlerStore & { remove: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn> } = {
    readServerHandlers: vi.fn(async () => new Map(docs)),
    save: vi.fn(async (name: string, document: Record<string, unknown>) => { docs.set(name, document); return { ok: true as const, path: '', spec: {} as never }; }),
    remove: vi.fn(async (name: string) => { docs.delete(name); }),
  };
  return port;
}

const scope = { env: {} as never, db: {} as never, bucket: {} as never, tenantId: 3, projectId: 7 };

beforeEach(() => {
  h.plan.mockReset();
  h.ensureQuietly.mockClear();
  h.reported.mockClear();
});

describe('agentHandlerFate — the ONE agent-handler offline rule', () => {
  const current = (over: Partial<HandlerSourceBlock> = {}): HandlerSourceBlock => ({ file: 'server.ts', line: 3, bodyHash: 'h1', by: 'agent', reason: 'computation', ...over });

  it('keeps a handler whose route did not move', () => {
    expect(agentHandlerFate(current(), needsAgent('srv-x', 'h1', 'middleware'))).toBe('keep');
  });
  it('flags a moved handler stale once, then keeps it', () => {
    expect(agentHandlerFate(current(), needsAgent('srv-x', 'h2', 'computation'))).toBe('stale');
    expect(agentHandlerFate(current({ stale: true }), needsAgent('srv-x', 'h2', 'computation'))).toBe('keep');
  });
  it('takes a moved handler offline for a NEW reason, or behind a guard', () => {
    expect(agentHandlerFate(current(), needsAgent('srv-x', 'h2', 'middleware'))).toBe('offline');
    expect(agentHandlerFate(current({ reason: 'computation' }), needsAgent('srv-x', 'h2', 'outbound-fetch'))).toBe('offline');
  });
  it('a handler stamped before reasons were recorded goes offline only behind a guard', () => {
    expect(agentHandlerFate(current({ reason: undefined }), needsAgent('srv-x', 'h2', 'outbound-fetch'))).toBe('stale');
    expect(agentHandlerFate(current({ reason: undefined }), needsAgent('srv-x', 'h2', 'middleware'))).toBe('offline');
  });
});

describe('publish — agent handlers (round 7, M6)', () => {
  it('regression: a publish takes an agent handler offline when its route now needs the agent for a NEW reason', async () => {
    const s = store({ 'srv-get-report': await agentDoc('srv-get-report', { bodyHash: 'h1', reason: 'computation' }) });
    h.store = s;
    h.plan.mockResolvedValue({ routes: [needsAgent('srv-get-report', 'h2', 'middleware')] });
    await syncServerConversionOnPublish(scope);
    expect(s.remove).toHaveBeenCalledWith('srv-get-report');
    expect(h.ensureQuietly).toHaveBeenCalledWith(scope);
  });

  it('regression: publish and Apply agree — both take the same handler offline', async () => {
    const existing = { 'srv-get-report': await agentDoc('srv-get-report', { bodyHash: 'h1', reason: 'computation' }) };
    const routes = [needsAgent('srv-get-report', 'h2', 'middleware')];
    const onPublish = await takeOutdatedAgentHandlersOffline(store(existing), async () => routes);
    const onApply = await applyPlan({ routes }, store(existing));
    expect(onPublish).toEqual(['srv-get-report']);
    expect(onApply.removed).toEqual(onPublish);
  });

  it('a publish never writes a handler: one whose body only moved stays as it is (Apply flags it stale)', async () => {
    const s = store({ 'srv-get-report': await agentDoc('srv-get-report', { bodyHash: 'h1', reason: 'computation' }) });
    await expect(takeOutdatedAgentHandlersOffline(s, async () => [needsAgent('srv-get-report', 'h2', 'computation')])).resolves.toEqual([]);
    expect(s.remove).not.toHaveBeenCalled();
    expect(s.save).not.toHaveBeenCalled();
  });

  it('does not run detection when conversion has no agent handler', async () => {
    const routes = vi.fn(async () => []);
    await expect(takeOutdatedAgentHandlersOffline(store({}), routes)).resolves.toEqual([]);
    expect(routes).not.toHaveBeenCalled();
  });

  it('regression: a failed detection is REPORTED and the collections still sync', async () => {
    h.store = store({ 'srv-get-report': await agentDoc('srv-get-report', { bodyHash: 'h1', reason: 'computation' }) });
    const failure = new Error('detection failed');
    h.plan.mockRejectedValue(failure);
    await expect(syncServerConversionOnPublish(scope)).resolves.toBeUndefined();
    expect(h.reported).toHaveBeenCalledWith(failure, expect.objectContaining({ operation: 'takeOutdatedAgentHandlersOffline' }));
    expect(h.ensureQuietly).toHaveBeenCalledWith(scope);
  });
});
