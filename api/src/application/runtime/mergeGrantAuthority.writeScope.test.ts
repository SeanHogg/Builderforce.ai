/**
 * HOST-G015 (round 4, L3): the merge-grant pre-check asks `wouldRunOnHost` with the SAME
 * write-scope answer the dispatcher routes by, so a write-scoped ticket pinned to a host is
 * judged a cloud run here too.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ onHost: vi.fn(async (..._a: unknown[]) => false), repos: vi.fn(async () => [] as unknown[]) }));
vi.mock('./runHostBinding', () => ({ wouldRunOnHost: h.onHost }));
vi.mock('../repos/taskRepoSet', () => ({ listTaskRepoBindings: h.repos }));
vi.mock('../auth/tenantMembership', () => ({ resolveTenantMembership: vi.fn() }));

import { mergeGrantDispatchRefusal } from './mergeGrantAuthority';

const dbWith = (row: unknown) => {
  const chain: Record<string, unknown> = {};
  chain.from = () => chain;
  chain.where = () => chain;
  chain.limit = async () => [row];
  return { select: () => chain } as never;
};

beforeEach(() => { vi.clearAllMocks(); });

describe('mergeGrantDispatchRefusal — write-scoped tickets', () => {
  it('regression: a ticket with tasks.write_paths is asked about as write-scoped', async () => {
    const task = { assignedAgentHostId: 5, assignedAgentRef: 'agent-1', writePaths: ['.builderforce/conversion/proposed/'] };
    await mergeGrantDispatchRefusal({} as never, dbWith(task), { tenantId: 7, taskId: 9 });
    expect(h.onHost).toHaveBeenCalledWith({}, 7, expect.objectContaining({ writeScoped: true }));
  });

  it('regression: a payload allowlist alone is write-scoped too', async () => {
    const task = { assignedAgentHostId: 5, assignedAgentRef: 'agent-1', writePaths: null };
    await mergeGrantDispatchRefusal({} as never, dbWith(task), { tenantId: 7, taskId: 9, payload: JSON.stringify({ writePaths: ['docs/'] }) });
    expect(h.onHost).toHaveBeenCalledWith({}, 7, expect.objectContaining({ writeScoped: true }));
  });

  it('an ordinary ticket is asked without the flag', async () => {
    const task = { assignedAgentHostId: 5, assignedAgentRef: 'agent-1', writePaths: null };
    await mergeGrantDispatchRefusal({} as never, dbWith(task), { tenantId: 7, taskId: 9 });
    expect(h.onHost.mock.calls[0]![2]).not.toHaveProperty('writeScoped');
  });
});
