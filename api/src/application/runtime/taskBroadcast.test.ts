/**
 * The broadcast fan-out (`POST /tasks/:taskId/broadcast`) is a host delivery like any other (pipeline-bench D4, B1): its payload
 * goes through THE strict-pin decision, so a caller's `modelStrict` is re-decided before any host sees it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const h = vi.hoisted(() => ({
  strict: new Set<string>(),
  sent: [] as Array<{ agentHostId: number; type: string; payload: Record<string, unknown> }>,
  failHost: undefined as number | undefined,
}));
const reportCaughtError = vi.fn();

vi.mock('./hostDelivery', () => ({
  getDispatchTargets: async () => [3, 4],
  dispatchToAgentHost: async (_env: unknown, agentHostId: number, message: { type: string; payload?: string }) => {
    if (agentHostId === h.failHost) throw new Error('relay down');
    h.sent.push({ agentHostId, type: message.type, payload: JSON.parse(message.payload ?? '{}') as Record<string, unknown> });
    return true;
  },
}));
vi.mock('./strictPinInputs', () => ({
  resolveDispatchRunModel: async (_env: unknown, _db: unknown, _tenantId: number, model: string | undefined) => (model ? { model } : {}),
  resolveDispatchEvermindPin: async (_env: unknown, _db: unknown, _tenantId: number, model: string) =>
    (h.strict.has(model) ? { evermindCoding: { model, qualified: true }, pinned: model } : {}),
  resolveDispatchTenantInputs: async () =>
    ({ effectivePlan: 'free', premiumOverride: false, premiumEntitled: false, isSuperadmin: false, byoVendors: [], registeredModels: [] }),
}));
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../observability/caughtErrorReporter')>()),
  reportCaughtError: (...a: unknown[]) => reportCaughtError(...a),
}));

import { broadcastTaskToHosts } from './taskBroadcast';

const task = { id: 42, title: 'Add auth', description: 'Wire login' };
/** A submitted execution whose stored payload is `stored` (what `submit` gated), or none (the caller's is the fallback). */
const executionWith = (stored?: Record<string, unknown>) => ({
  id: 99, status: 'queued', toPlain: () => ({ id: 99, status: 'queued', ...(stored ? { payload: JSON.stringify(stored) } : {}) }),
});
const broadcast = (stored: Record<string, unknown> | undefined, callerPayload?: Record<string, unknown>) =>
  broadcastTaskToHosts({} as never, {} as Db, 1, {
    execution: executionWith(stored), payload: callerPayload ? JSON.stringify(callerPayload) : undefined, task,
  });

beforeEach(() => { h.strict.clear(); h.sent.length = 0; h.failHost = undefined; reportCaughtError.mockClear(); });

describe('broadcastTaskToHosts', () => {
  it('regression: a caller-stamped modelStrict on a broadcast is re-decided, never forwarded to a host', async () => {
    const results = await broadcast({ model: 'vendor/m', modelStrict: true });
    expect(results).toEqual([{ agentHostId: 3, delivered: true }, { agentHostId: 4, delivered: true }]);
    expect(h.sent.map((s) => s.payload)).toEqual([{ model: 'vendor/m' }, { model: 'vendor/m' }]);
    expect(h.sent.every((s) => s.type === 'task.broadcast')).toBe(true);
  });

  it('regression: the server\'s decision reaches every host', async () => {
    h.strict.add('evermind/head-1');
    await broadcast(undefined, { model: 'evermind/head-1' });
    expect(h.sent.map((s) => s.payload)).toEqual([
      { model: 'evermind/head-1', modelStrict: true }, { model: 'evermind/head-1', modelStrict: true },
    ]);
  });

  it('a host whose delivery throws is reported and marked undelivered, the others still served', async () => {
    h.failHost = 3;
    const results = await broadcast({ model: 'vendor/m' });
    expect(results).toEqual([{ agentHostId: 3, delivered: false }, { agentHostId: 4, delivered: true }]);
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'broadcastTaskToHosts' }));
  });
});
