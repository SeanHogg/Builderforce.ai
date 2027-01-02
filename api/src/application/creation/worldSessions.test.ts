import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOST_SESSION_MARKS, MOST_WORLD_MARKS, type SessionMark } from '@builderforce/creation-canvas-contract';

const reported = vi.hoisted(() => vi.fn());
vi.mock('../observability/caughtErrorReporter', async (importOriginal) => ({ ...(await importOriginal<object>()), reportCaughtError: reported }));

import { WorldSessions, type ClosedTo, type StoredWorldSession, type WorldSessionStore } from './worldSessions';

const GROUND = { tenantId: 314, segmentId: '99999999-9999-4999-8999-999999999999' };
const marks = (count: number): SessionMark[] => Array.from({ length: count }, (_, at) => ['note', at * 10, 0, 260, 180]);
const session = (id: string, count: number, markRefs: unknown = []): StoredWorldSession => ({
  id, title: id, createdAt: new Date('2026-12-01T00:00:00.000Z'), worldArea: null, preview: { objectCount: count, objects: [], marks: marks(count), markRefs },
  revision: 4, role: 'owner', needsYou: 0, running: false,
});

const store = { sessionsOf: vi.fn<WorldSessionStore['sessionsOf']>(), takenByOthers: vi.fn(async () => []), place: vi.fn() };
const closedTo = vi.fn<ClosedTo>();
/** These projects are closed to whoever reads. */
const closed = (...ids: string[]) => closedTo.mockResolvedValue(({ resourceId }) => ids.includes(resourceId ?? ''));
/** Each time another person, so no test reads what another one cached. */
let person = 0;
const listOf = async (userId = `ann${person}`) => (await new WorldSessions(store, closedTo, {} as never).list(GROUND, userId)).sessions;
const told = async () => Object.fromEntries((await listOf()).map((row) => [row.id, row.marks?.length ?? 0]));

beforeEach(() => {
  person += 1;
  reported.mockReset();
  store.sessionsOf.mockReset();
  closedTo.mockReset();
  closed();
});

describe('what the World is told to stand in its sessions', () => {
  it('regression: all sessions together tell of no more than the World takes, and each of them tells of some', async () => {
    store.sessionsOf.mockResolvedValue([session('small', 2), ...Array.from({ length: 499 }, (_, at) => session(`s${at}`, MOST_SESSION_MARKS))]);
    const counts = await told();
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(MOST_WORLD_MARKS);
    expect(counts.small).toBe(2);
    expect(Math.min(...Object.values(counts))).toBeGreaterThan(0);
  });

  it('regression: a viewer receives marks only for what they may read, and is told where they are withheld', async () => {
    store.sessionsOf.mockResolvedValue([session('open', 3, [['project', '1']]), session('closed', 3, [['project', '1'], ['project', '9']]), session('bare', 0)]);
    closed('9');
    const rows = await listOf();
    expect(rows.map(({ id, marks: shown, marksWithheld }) => [id, shown?.length, marksWithheld])).toEqual([['open', 3, undefined], ['closed', undefined, true], ['bare', undefined, undefined]]);
    const project = (resourceId: string) => ({ resourceType: 'project', resourceId });
    expect(closedTo.mock.calls).toEqual([[[project('1'), project('1'), project('9')], { ...GROUND, userId: `ann${person}` }]]);
  });

  it('regression: marks that do not say what is behind them are withheld', async () => {
    store.sessionsOf.mockResolvedValue([session('silent', 3, null), session('open', 3)]);
    expect(await told()).toEqual({ silent: 0, open: 3 });
  });

  it('regression: that is asked at every read, also of a list that is cached', async () => {
    store.sessionsOf.mockResolvedValue([session('a', 3, [['project', '9']])]);
    expect(await told()).toEqual({ a: 3 });
    closed('9');
    expect(await told()).toEqual({ a: 0 });
    closed();
    expect(await told()).toEqual({ a: 3 });
    expect(store.sessionsOf).toHaveBeenCalledTimes(1);
  });

  it('regression: where it cannot be asked the list still comes, with every mark withheld, and the error is reported', async () => {
    store.sessionsOf.mockResolvedValue([session('a', 3, [['project', '1']]), session('b', 2), session('bare', 0)]);
    const failure = new Error('no answer');
    closedTo.mockRejectedValue(failure);
    expect((await listOf()).map(({ id, marks: shown, marksWithheld }) => [id, shown, marksWithheld])).toEqual([['a', undefined, true], ['b', undefined, true], ['bare', undefined, undefined]]);
    expect(reported).toHaveBeenCalledWith(failure, expect.objectContaining({ operation: 'openTo' }));
  });

  it('nothing is asked about sessions that tell of nothing', async () => {
    store.sessionsOf.mockResolvedValue([session('a', 0)]);
    await told();
    expect(closedTo).not.toHaveBeenCalled();
  });

  it('a session comes with the revision of its board, and the answer does not name what is behind its marks', async () => {
    store.sessionsOf.mockResolvedValue([session('a', 1, [['project', '1']])]);
    const answer = await new WorldSessions(store, closedTo, {} as never).list(GROUND, `ann${person}`);
    expect(answer.sessions[0]).toMatchObject({ id: 'a', revision: 4 });
    expect(Object.keys(answer).sort()).toEqual(['sessions', 'taken']);
    expect(JSON.stringify(answer)).not.toContain('project');
  });
});
