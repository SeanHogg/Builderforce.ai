/** What follows a change of a whole session: what is brought up to date, and who is told. The ports are faked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const after = vi.hoisted(() => ({ access: vi.fn(), refs: vi.fn(), agentsGone: vi.fn(), agentsChanged: vi.fn(), pruned: vi.fn(), snapshot: vi.fn(), listChanged: vi.fn(), archiveChanged: vi.fn(), quota: vi.fn(), storage: vi.fn(), reported: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: after.reported }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: after.storage }));
vi.mock('./sessionAccess', () => ({ resolveSessionAccess: after.access }));
vi.mock('./sessionQuota', () => ({ creationSessionQuota: after.quota }));
vi.mock('../canvas/agents/seatedAgents', () => ({ agentRefsOfTenant: after.refs }));
vi.mock('../canvas/agents/sessionAgentAssignments', () => ({ removeAllSessionAgents: after.agentsGone }));
vi.mock('../agent/AgentAssignmentService', () => ({ bumpAgentAssignmentsVersion: after.agentsChanged }));
vi.mock('./boardHistoryCap', () => ({ pruneBoardHistory: after.pruned }));
vi.mock('./boardSnapshotWriter', () => ({ writeBoardSnapshot: after.snapshot }));
vi.mock('./sessionArchive', () => ({ sessionArchiveChanged: after.archiveChanged }));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: after.listChanged }));

import { SessionWork } from './sessionWork';

const NOW = new Date('2027-01-01T12:00:00.000Z');
const ASKER = { tenantId: 9, userId: 'ann' };
/** In another workspace than the asker's, as it can be for a platform administrator. */
const SESSION = { id: 's', tenantId: 11, title: 'Budget', revision: 4 };
/** The one that goes into it, or comes back out of it. */
const OTHER = { id: 'o', tenantId: 11, title: 'Launch', revision: 2 };
const env = {} as never, db = {} as never;
const merges = { merge: vi.fn(), unmerge: vi.fn() }, removals = { contents: vi.fn(), remove: vi.fn(), restore: vi.fn(), setArchived: vi.fn(), peopleOf: vi.fn() }, news = { changed: vi.fn(), listsChanged: vi.fn() }, devices = { boardsChanged: vi.fn() };
const work = () => new SessionWork(db, env, { merges, removals, news, devices }, () => NOW);

beforeEach(() => {
  for (const call of [...Object.values(after), ...Object.values(merges), ...Object.values(removals), ...Object.values(news), devices.boardsChanged]) call.mockReset().mockResolvedValue(undefined);
  after.refs.mockResolvedValue('refs');
  after.access.mockResolvedValue({ session: { tenantId: 11 }, role: 'owner' });
});

describe('a whole session is changed', () => {
  it('a merge is named, and everything read from the merged board is brought up to date', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    const merged = await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(merges.merge).toHaveBeenCalledWith(ASKER, { sourceSessionId: 'o', shift: { x: 120, y: 120 }, targetSessionId: 's', mergeId: merged.mergeId, refs: 'refs', now: NOW });
    expect(after.snapshot).toHaveBeenCalledWith(db, 11, 's');
    expect(after.pruned).toHaveBeenCalledWith(db, env, { tenantId: 11, sessionId: 's' });
    expect(after.agentsChanged).toHaveBeenCalledWith(env, 11);
    expect(after.listChanged).toHaveBeenCalledWith(env, 11);
  });

  it('regression: the World\'s lists are read again once the merged board\'s snapshot is written', async () => {
    const order: string[] = [];
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    after.snapshot.mockImplementation(async () => { await Promise.resolve(); order.push('snapshot'); });
    after.listChanged.mockImplementation(async () => { order.push('lists'); });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(order).toEqual(['snapshot', 'lists']);
  });

  it('regression: after several merges into one the board is brought up to date once, also when the last one fails', async () => {
    const third = { ...OTHER, id: 't' }, final = { ...SESSION, revision: 6 }, broken = new Error('offline');
    merges.merge.mockResolvedValueOnce({ kind: 'merged', session: SESSION, source: OTHER }).mockResolvedValueOnce({ kind: 'merged', session: final, source: third }).mockRejectedValueOnce(broken);
    await expect(work().mergeSeveral(ASKER, 's', async (merge) => {
      const first = await merge({ sourceSessionId: 'o' });
      expect(after.snapshot).not.toHaveBeenCalled();
      expect((await merge({ sourceSessionId: 't' })).mergeId).not.toBe(first.mergeId);
      await merge({ sourceSessionId: 'x' });
    })).rejects.toBe(broken);
    expect(after.snapshot.mock.calls).toEqual([[db, 11, 's']]);
    expect(after.pruned).toHaveBeenCalledTimes(1);
    expect(devices.boardsChanged.mock.calls).toEqual([[11, ['s', 'o', 't']]]);
    expect(news.changed.mock.calls).toEqual([[final], [OTHER], [third]]);
  });

  it('regression: everyone who has the board open is told of each of the four', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    merges.unmerge.mockResolvedValue({ kind: 'unmerged', session: SESSION, source: OTHER });
    await work().unmerge(ASKER, 's', 'm');
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    await work().remove(ASKER, 's');
    removals.restore.mockResolvedValue({ kind: 'restored', session: SESSION });
    await work().restore(ASKER, 's');
    expect(news.changed.mock.calls.filter(([of]) => of === SESSION)).toHaveLength(4);
  });

  it('regression: so is everyone who has the session open that a merge takes away or brings back', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(news.changed).toHaveBeenCalledWith(OTHER);
    merges.unmerge.mockResolvedValue({ kind: 'unmerged', session: SESSION, source: OTHER });
    await work().unmerge(ASKER, 's', 'm');
    expect(news.changed.mock.calls.filter(([of]) => of === OTHER)).toHaveLength(2);
  });

  it('regression: a session archived with others is announced as one archived alone is, and one that was there is not', async () => {
    removals.setArchived.mockResolvedValueOnce({ kind: 'archived', session: SESSION }).mockResolvedValueOnce({ kind: 'already', session: SESSION });
    await work().setArchived(ASKER, 's', true);
    await work().setArchived(ASKER, 's', true);
    expect(after.archiveChanged.mock.calls).toEqual([[db, env, ASKER, [SESSION], true]]);
    expect(news.changed).toHaveBeenCalledTimes(1);
  });

  it('regression: what follows several deletions comes once, also when a later one fails', async () => {
    const broken = new Error('offline');
    removals.remove.mockResolvedValueOnce({ kind: 'deleted', session: SESSION }).mockResolvedValueOnce({ kind: 'deleted', session: OTHER }).mockRejectedValueOnce(broken);
    await expect(work().changeSeveral(ASKER, async (change) => {
      await change.remove('s');
      await change.remove('o');
      expect(after.agentsGone).not.toHaveBeenCalled();
      await change.remove('x');
    })).rejects.toBe(broken);
    expect(after.agentsGone.mock.calls).toEqual([[db, 11, ['s', 'o'], env]]);
    expect(devices.boardsChanged.mock.calls).toEqual([[11, ['s', 'o']]]);
    for (const once of [after.listChanged, news.listsChanged]) expect(once).toHaveBeenCalledTimes(1);
    expect(news.changed.mock.calls).toEqual([[SESSION], [OTHER]]);
  });

  it('regression: several that come back are followed up once per workspace and kind of change', async () => {
    const elsewhere = { ...OTHER, id: 'e', tenantId: 12 };
    removals.setArchived.mockResolvedValueOnce({ kind: 'unarchived', session: SESSION }).mockResolvedValueOnce({ kind: 'unarchived', session: OTHER });
    removals.restore.mockResolvedValue({ kind: 'restored', session: elsewhere });
    await work().changeSeveral(ASKER, async (change) => {
      await change.setArchived('s', false);
      await change.setArchived('o', false);
      await change.restore('e');
    });
    expect(after.archiveChanged.mock.calls).toEqual([[db, env, ASKER, [SESSION, OTHER], false]]);
    expect(news.listsChanged.mock.calls).toEqual([[11], [12]]);
    expect(news.changed).toHaveBeenCalledTimes(3);
  });

  it('regression: who is left out by a merge is told of sessions the person may merge, and of no other', async () => {
    const [ann, bob] = [{ id: 'ann', name: 'Ann' }, { id: 'bob', name: 'Bob' }];
    removals.peopleOf.mockResolvedValue(new Map([['s', [ann]], ['o', [ann, bob]]]));
    expect(await work().leftOut(ASKER, 's', ['o', 'closed'])).toEqual([bob]);
    expect(removals.peopleOf).toHaveBeenCalledWith(11, ['s', 'o', 'closed'], 'ann');
    expect(await work().leftOut(ASKER, 'closed', ['o'])).toEqual([]);
  });

  it('regression: what devices pull follows a merge of both, a deletion and a return, and the archive changes none of it', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    merges.unmerge.mockResolvedValue({ kind: 'unmerged', session: SESSION, source: OTHER });
    removals.setArchived.mockResolvedValue({ kind: 'archived', session: SESSION });
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    removals.restore.mockResolvedValue({ kind: 'restored', session: SESSION });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    await work().unmerge(ASKER, 's', 'm');
    await work().setArchived(ASKER, 's', true);
    await work().remove(ASKER, 's');
    await work().restore(ASKER, 's');
    expect(devices.boardsChanged.mock.calls).toEqual([[11, ['s', 'o']], [11, ['s', 'o']], [11, ['s']], [11, ['s']]]);
  });

  it('regression: what was done is answered as done when something after it fails, and the rest still follows', async () => {
    const broken = new Error('offline');
    const followUps = [after.snapshot, after.agentsGone, after.agentsChanged, after.listChanged, after.archiveChanged, news.changed, news.listsChanged];
    for (const call of followUps) call.mockRejectedValue(broken);
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION, source: OTHER });
    expect(await work().merge(ASKER, 's', { sourceSessionId: 'o' })).toMatchObject({ kind: 'merged', mergeId: expect.any(String) });
    expect(devices.boardsChanged).toHaveBeenCalledTimes(1);
    expect(after.reported).toHaveBeenCalledWith(broken, expect.objectContaining({ operation: 'snapshot' }));
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    expect(await work().remove(ASKER, 's')).toMatchObject({ kind: 'deleted' });
    removals.restore.mockResolvedValue({ kind: 'restored', session: SESSION });
    expect(await work().restore(ASKER, 's')).toMatchObject({ kind: 'restored' });
    removals.setArchived.mockResolvedValue({ kind: 'archived', session: SESSION });
    expect(await work().setArchived(ASKER, 's', true)).toMatchObject({ kind: 'archived' });
  });

  it('regression: a merge asks for room in the storage first, and a deletion does not', async () => {
    const full = new Error('full');
    after.storage.mockRejectedValue(full);
    await expect(work().merge(ASKER, 's', { sourceSessionId: 'o' })).rejects.toBe(full);
    expect(merges.merge).not.toHaveBeenCalled();
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    expect(await work().remove(ASKER, 's')).toMatchObject({ kind: 'deleted' });
  });

  it('regression: the storage and the agents a merge counts with are those of the session\'s workspace, and the asker\'s own for one they may not open', async () => {
    merges.merge.mockResolvedValue({ kind: 'missing' });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(after.storage).toHaveBeenLastCalledWith(db, 11, { env });
    expect(after.refs).toHaveBeenLastCalledWith(db, env, 11);
    after.access.mockResolvedValue(null);
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(after.storage).toHaveBeenLastCalledWith(db, 9, { env });
  });

  it('regression: one that comes back is asked for the plan\'s room, as a new one is', async () => {
    const quota = { used: 3, limit: 3, allowed: false, currentPlan: 'free' };
    const tx = {} as never;
    after.quota.mockResolvedValue(quota);
    // The store asks inside its transaction, with the workspace the session is in.
    removals.restore.mockImplementation(async (_asker, _id, _now, quotaOf) => ({ kind: 'quota', quota: await quotaOf(tx, 11) }));
    expect(await work().restore(ASKER, 's')).toEqual({ kind: 'quota', quota });
    expect(after.quota.mock.calls).toEqual([[tx, env, { tenantId: 11, userId: 'ann' }]]);
    expect(after.quota.mock.calls[0]![0]).toBe(tx);
    expect(news.changed).not.toHaveBeenCalled();
  });

  it('a deleted session leaves no agent assigned to it', async () => {
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    await work().remove(ASKER, 's');
    expect(after.agentsGone).toHaveBeenCalledWith(db, 11, ['s'], env);
  });

  it('one that was refused changes nothing and is told to nobody', async () => {
    const refused = { kind: 'refused', refusal: 'session_running' };
    for (const call of [merges.merge, merges.unmerge, removals.remove, removals.restore]) call.mockResolvedValue(refused);
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    await work().unmerge(ASKER, 's', 'm');
    expect(await work().remove(ASKER, 's')).toBe(refused);
    expect(await work().restore(ASKER, 's')).toBe(refused);
    for (const call of [news.changed, after.snapshot, after.listChanged, after.agentsGone]) expect(call).not.toHaveBeenCalled();
  });
});
