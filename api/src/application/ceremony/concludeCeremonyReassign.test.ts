import { describe, expect, it } from 'vitest';
import { CEREMONY_TARGET_TYPE as fromConclude } from './concludeCeremony';
import { CEREMONY_TARGET_TYPE, agentTargets, loadDeclinedRsvps, loadPtoAt, loadReassignableTasks } from './concludeCeremonyReassign';

describe('concludeCeremonyReassign', () => {
  it('concludeCeremony re-exports the one journal target type', () => {
    expect(fromConclude).toBe(CEREMONY_TARGET_TYPE);
    expect(CEREMONY_TARGET_TYPE).toBe('ceremony_session');
  });

  it('agentTargets keeps only agent seats with a ref, in turn order', () => {
    const targets = agentTargets([
      { memberKind: 'human', memberRef: 'u1', memberName: 'Ada', turnOrder: 0 },
      { memberKind: 'cloud_agent', memberRef: 'b', memberName: 'B', turnOrder: 2 },
      { memberKind: 'cloud_agent', memberRef: 'a', memberName: 'A', turnOrder: 1 },
      { memberKind: 'cloud_agent', memberRef: '', memberName: 'Ghost', turnOrder: 3 },
    ]);
    expect(targets.map((t) => t.memberRef)).toEqual(['a', 'b']);
  });

  it('reads nothing without an input: no meeting, no humans, no owners', async () => {
    const neverCalled = { select: () => { throw new Error('must not query'); } } as never;
    expect((await loadDeclinedRsvps(neverCalled, 1, null)).size).toBe(0);
    expect((await loadPtoAt({} as never, neverCalled, 1, [{ memberKind: 'cloud_agent', memberRef: 'a' }], new Date())).size).toBe(0);
    expect(await loadReassignableTasks(neverCalled, 1, 2, [])).toEqual([]);
  });
});
