import { beforeEach, expect, it, vi } from 'vitest';
import { assignment } from './sessionAgentTestkit';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: api }));

import { ApiRequestError } from '@/lib/apiClient';
import { assignSessionAgent } from './assignAgent';

const CMO = { kind: 'builtin' as const, ref: 'seat:growth', name: 'CMO', role: null, area: 'reach' as const };
beforeEach(() => { api.list.mockReset(); api.save.mockReset(); });

it('regression: an agent is given a job in one step, asking before each change', async () => {
  const saved = assignment({ agentKind: 'builtin', agentRef: 'seat:growth', name: 'CMO' });
  api.list.mockResolvedValue([]);
  api.save.mockResolvedValue(saved);
  expect(await assignSessionAgent('s1', CMO, 'Plan the launch')).toEqual({ agent: saved, already: false });
  expect(api.save).toHaveBeenCalledExactlyOnceWith('s1', expect.objectContaining({
    agentKind: 'builtin', agentRef: 'seat:growth', name: 'CMO', instructions: 'Plan the launch', access: { objects: {}, default: 'ask', askFirst: [] },
  }));
});

it('regression: the save is for a new agent only, and one somebody else assigned meanwhile keeps what it has', async () => {
  const there = assignment({ agentRef: 'seat:growth', instructions: 'Write the posts' });
  api.list.mockResolvedValueOnce([]).mockResolvedValue([there]);
  api.save.mockRejectedValue(new ApiRequestError('This agent is already assigned here. Nothing changed.', 409, 'already_assigned'));
  expect(await assignSessionAgent('s1', CMO)).toEqual({ agent: there, already: true });
  expect(api.save).toHaveBeenCalledExactlyOnceWith('s1', expect.objectContaining({ onlyIfNew: true }));
  api.list.mockReset().mockResolvedValue([]);
  const other = new ApiRequestError('It is assigned as another kind of agent', 409);
  api.save.mockRejectedValue(other);
  await expect(assignSessionAgent('s1', CMO)).rejects.toBe(other);
});

it('regression: one that has a job already keeps it, as it is saved now', async () => {
  const there = assignment({ agentRef: 'seat:growth', instructions: 'Write the posts' });
  api.list.mockResolvedValue([there]);
  expect(await assignSessionAgent('s1', CMO)).toEqual({ agent: there, already: true });
  expect(api.save).not.toHaveBeenCalled();
});
