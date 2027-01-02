/** What follows a change of a whole session: what is brought up to date, and who is told. The ports are faked. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const after = vi.hoisted(() => ({ refs: vi.fn(), agentsGone: vi.fn(), agentsChanged: vi.fn(), pruned: vi.fn(), snapshot: vi.fn(), listChanged: vi.fn() }));
vi.mock('../canvas/agents/seatedAgents', () => ({ agentRefsOfTenant: after.refs }));
vi.mock('../canvas/agents/sessionAgentAssignments', () => ({ removeAllSessionAgents: after.agentsGone }));
vi.mock('../agent/AgentAssignmentService', () => ({ bumpAgentAssignmentsVersion: after.agentsChanged }));
vi.mock('./boardHistoryCap', () => ({ pruneBoardHistory: after.pruned }));
vi.mock('./boardSnapshotWriter', () => ({ writeBoardSnapshot: after.snapshot }));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: after.listChanged }));

import { SessionWork } from './sessionWork';

const NOW = new Date('2027-01-01T12:00:00.000Z');
const ASKER = { tenantId: 9, userId: 'ann' };
/** In another workspace than the asker's, as it can be for a platform administrator. */
const SESSION = { id: 's', tenantId: 11, title: 'Budget', revision: 4 };
const env = {} as never, db = {} as never;
const merges = { merge: vi.fn(), unmerge: vi.fn() }, removals = { contents: vi.fn(), remove: vi.fn(), restore: vi.fn() }, news = { changed: vi.fn() };
const work = () => new SessionWork(db, env, { merges, removals, news }, () => NOW);

beforeEach(() => {
  for (const call of [...Object.values(after), ...Object.values(merges), ...Object.values(removals), news.changed]) call.mockReset().mockResolvedValue(undefined);
  after.refs.mockResolvedValue('refs');
});

describe('a whole session is changed', () => {
  it('a merge is named, and everything read from the merged board is brought up to date', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION });
    const merged = await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    expect(merges.merge).toHaveBeenCalledWith(ASKER, { sourceSessionId: 'o', shift: { x: 120, y: 120 }, targetSessionId: 's', mergeId: merged.mergeId, refs: 'refs', now: NOW });
    expect(after.snapshot).toHaveBeenCalledWith(db, 11, 's');
    expect(after.pruned).toHaveBeenCalledWith(db, env, { tenantId: 11, sessionId: 's' });
    expect(after.agentsChanged).toHaveBeenCalledWith(env, 11);
    expect(after.listChanged).toHaveBeenCalledWith(env, 11);
  });

  it('regression: everyone who has the board open is told of each of the four', async () => {
    merges.merge.mockResolvedValue({ kind: 'merged', session: SESSION });
    await work().merge(ASKER, 's', { sourceSessionId: 'o' });
    merges.unmerge.mockResolvedValue({ kind: 'unmerged', session: SESSION });
    await work().unmerge(ASKER, 's', 'm');
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    await work().remove(ASKER, 's');
    removals.restore.mockResolvedValue({ kind: 'restored', session: SESSION });
    await work().restore(ASKER, 's');
    expect(news.changed.mock.calls).toEqual([[SESSION], [SESSION], [SESSION], [SESSION]]);
  });

  it('a deleted session leaves no agent assigned to it', async () => {
    removals.remove.mockResolvedValue({ kind: 'deleted', session: SESSION });
    await work().remove(ASKER, 's');
    expect(after.agentsGone).toHaveBeenCalledWith(db, 11, 's', env);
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
