// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { activeRuns, publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { runtimeIsElsewhere, useRuntimeElsewhere } from './runtimeElsewhere';
import { reportSiteRun, resetSiteRuns } from './siteRunRegistry';

const run = (projectId: string, siteId?: string, { stopped = false, targetId = 'browser' } = {}) => {
  const session = { targetId, services: () => [], onState: () => () => undefined, stopped: () => stopped } as unknown as RunSession;
  publishActiveRun({ projectId, ...(siteId && { siteId }), session, declined: [], blueprint: null });
  return session;
};

afterEach(() => {
  resetSiteRuns();
  for (const held of activeRuns()) withdrawActiveRun(held.projectId, held.session);
});

describe('whether another app has the tab\'s runtime', () => {
  it('regression: a card\'s run is elsewhere for a copy of that card, and not for the card itself', () => {
    run('7', 'a');
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'b' })).toBe(true);
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'a' })).toBe(false);
  });

  it('a card that runs an app with no manifest counts, from the moment it starts', () => {
    reportSiteRun('a', 'starting');
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'b' })).toBe(true);
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'a' })).toBe(false);
    reportSiteRun('a', 'failed');
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'b' })).toBe(false);
  });

  it('a run that stopped, one in a container, and the asker\'s own are not elsewhere', () => {
    run('1', undefined, { stopped: true });
    run('2', undefined, { targetId: 'container' });
    const own = run('3');
    expect(runtimeIsElsewhere({ projectId: '4', session: own })).toBe(false);
    expect(runtimeIsElsewhere(null)).toBe(false);
  });

  it('a surface that holds no run sees the same app run by another surface', () => {
    run('7', 'a');
    expect(runtimeIsElsewhere({ projectId: '7', siteId: 'a', session: null })).toBe(true);
  });

  it('is heard as it changes', () => {
    const { result } = renderHook(() => useRuntimeElsewhere({ projectId: '7', siteId: 'b' }));
    expect(result.current).toBe(false);
    let session!: RunSession;
    act(() => { session = run('7', 'a'); });
    expect(result.current).toBe(true);
    act(() => withdrawActiveRun('7', session));
    expect(result.current).toBe(false);
  });
});
