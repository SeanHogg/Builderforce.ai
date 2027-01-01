/** GET /api/meetings hands the signed-in caller and the query's filters to the one list read. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7); c.set('segmentId', 'seg-1'); c.set('userId', 'ann'); c.set('role', 'developer');
    await next();
  },
  isManager: () => false,
}));
const listMeetings = vi.fn(async (..._args: unknown[]) => [] as unknown[]);
vi.mock('../../application/meetings/listMeetings', () => ({ listMeetings: (...args: unknown[]) => listMeetings(...args) }));
vi.mock('./realtimeRelay', () => ({ relayToRoom: vi.fn() }));

const { createMeetingRoutes } = await import('./meetingRoutes');
const db = {} as Db;
const get = (path: string) => createMeetingRoutes(db).request(path, {}, {});

beforeEach(() => { listMeetings.mockClear(); });

describe('GET /', () => {
  it('regression: the list is read for the signed-in caller, in their segment', async () => {
    const response = await get('/');
    expect(await response.json()).toEqual({ meetings: [] });
    expect(listMeetings).toHaveBeenCalledWith(db, { tenantId: 7, userId: 'ann', role: 'developer' }, {
      segmentId: 'seg-1', projectId: undefined, ticketId: undefined, jobId: undefined, engagementId: undefined, upcoming: true,
    });
  });

  it('passes the filters on', async () => {
    await get('/?projectId=3&ticketId=9&jobId=j&engagementId=e&scope=all');
    expect(listMeetings.mock.calls[0]?.[2]).toEqual({ segmentId: 'seg-1', projectId: 3, ticketId: 9, jobId: 'j', engagementId: 'e', upcoming: false });
  });
});
