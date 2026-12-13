import { describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';

const reportCaughtError = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

const { loadObjectSchedules } = await import('./sessionScheduleStore');

describe('loadObjectSchedules', () => {
  it('regression: a failed read degrades to no object schedules and is reported, so a due session-level run still fires', async () => {
    const db = { select: () => { throw new Error('db down'); } } as unknown as Db;
    await expect(loadObjectSchedules(db, 's1', 'UTC')).resolves.toEqual([]);
    expect(reportCaughtError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'loadObjectSchedules', context: { sessionId: 's1' } }));
  });
});
