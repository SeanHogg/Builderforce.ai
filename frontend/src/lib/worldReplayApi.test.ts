import { beforeEach, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('./apiClient', () => ({ apiRequest }));

import { worldReplayApi } from './worldReplayApi';

beforeEach(() => { apiRequest.mockReset().mockResolvedValue({ events: [] }); });

it('reads a project\'s range', async () => {
  await worldReplayApi.read({ kind: 'project', projectId: 12 }, { from: 1, to: 2 });
  expect(apiRequest).toHaveBeenCalledWith('/api/projects/12/world-replay?from=1&to=2');
});

it('reads a board\'s next page', async () => {
  await worldReplayApi.read({ kind: 'session', sessionId: 'a/b' }, { from: 1, to: 2, cursor: 'c+d', limit: 50 });
  expect(apiRequest).toHaveBeenCalledWith('/api/creation-sessions/a%2Fb/world-replay?from=1&to=2&cursor=c%2Bd&limit=50');
});
