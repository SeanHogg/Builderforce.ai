import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The world-replay routes are thin: they pass who is asking, the target and the range to the use case, answer one 404 for
 * "not there" and "not yours", and a bad range with a 400 that says what was wrong.
 */
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 7);
    c.set('segmentId', 'seg');
    c.set('userId', 'ann');
    c.set('role', 'developer');
    await next();
  },
}));
const readWorldReplay = vi.hoisted(() => vi.fn());
vi.mock('../../application/worldReplay/readWorldReplay', () => ({ readWorldReplay }));

import { RequestValidationError } from '../../domain/shared/errors';
import { createProjectWorldReplayRoutes, createSessionWorldReplayRoutes } from './worldReplayRoutes';

const db = {} as never;
const viewer = { tenantId: 7, segmentId: 'seg', userId: 'ann', role: 'developer' };
const page = { events: [], more: false };

beforeEach(() => { readWorldReplay.mockReset().mockResolvedValue(page); });

describe('GET /:projectId/world-replay', () => {
  it('asks the use case for the caller and answers its page', async () => {
    const response = await createProjectWorldReplayRoutes(db).request('/12/world-replay?from=1&to=2&cursor=abc&limit=5');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(page);
    expect(readWorldReplay.mock.calls[0]!.slice(1)).toEqual([db, viewer, { kind: 'project', projectId: 12 }, { from: '1', to: '2', cursor: 'abc', limit: '5' }]);
  });

  it('answers 404 for a project the viewer may not read and for an id that is none', async () => {
    readWorldReplay.mockResolvedValue(null);
    expect((await createProjectWorldReplayRoutes(db).request('/12/world-replay?from=1&to=2')).status).toBe(404);
    expect((await createProjectWorldReplayRoutes(db).request('/nope/world-replay?from=1&to=2')).status).toBe(404);
    expect(readWorldReplay).toHaveBeenCalledTimes(1);
  });

  it('answers 400 for a bad range', async () => {
    readWorldReplay.mockRejectedValue(new RequestValidationError([{ path: 'to', message: 'to must be after from' }]));
    const response = await createProjectWorldReplayRoutes(db).request('/12/world-replay?from=2&to=1');
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'invalid_request', issues: [{ path: 'to' }] });
  });
});

describe('GET /:id/world-replay', () => {
  it('reads the board the path names', async () => {
    await createSessionWorldReplayRoutes(db).request('/11111111-1111-4111-8111-111111111111/world-replay?from=1&to=2');
    expect(readWorldReplay.mock.calls[0]![3]).toEqual({ kind: 'session', sessionId: '11111111-1111-4111-8111-111111111111' });
  });

  it('a board the viewer is not a member of is a 404', async () => {
    readWorldReplay.mockResolvedValue(null);
    expect((await createSessionWorldReplayRoutes(db).request('/x/world-replay?from=1&to=2')).status).toBe(404);
  });
});
