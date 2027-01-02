import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RunSession } from '@/lib/runTarget/runTarget';

const tab = vi.hoisted(() => ({ launched: undefined as { session: unknown } | undefined, listeners: new Set<() => void>() }));
vi.mock('./tabWorkforces', () => ({
  workforceFor: (projectId: string) => (projectId === '7' ? tab.launched : undefined),
  runStopped: (session: { stopped?: () => boolean }) => session.stopped?.() ?? false,
  subscribeWorkforces: (listener: () => void) => { tab.listeners.add(listener); return () => tab.listeners.delete(listener); },
}));

import { activeRuns, publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import { cardRunIsUp, cardWorkforceFor, subscribeCardWorkforces } from './cardWorkforce';

const run = (siteId?: string, stopped = false) => {
  const session = { services: () => [], onState: () => () => undefined, stopped: () => stopped } as unknown as RunSession;
  publishActiveRun({ projectId: '7', ...(siteId && { siteId }), session, declined: [], blueprint: null });
  return session;
};

afterEach(() => {
  tab.launched = undefined;
  for (const held of activeRuns()) withdrawActiveRun(held.projectId, held.session);
});

describe('the workforce of one card', () => {
  it('regression: a copied card does not show the workforce that works in the other card\'s run', () => {
    run('a');
    tab.launched = { session: run('b') };
    expect(cardWorkforceFor('7', 'b')).toBe(tab.launched);
    expect(cardWorkforceFor('7', 'a')).toBeUndefined();
    expect(cardWorkforceFor('7', 'c')).toBeUndefined();
    expect(cardWorkforceFor('7')).toBe(tab.launched);
  });

  it('the workforce of a run that names no card is every card\'s', () => {
    tab.launched = { session: run() };
    expect(cardWorkforceFor('7', 'a')).toBe(tab.launched);
  });

  it('is heard when a run comes or goes, not only when a workforce does', () => {
    const heard = vi.fn();
    const off = subscribeCardWorkforces(heard);
    run('a');
    tab.listeners.forEach((listener) => listener());
    expect(heard).toHaveBeenCalledTimes(2);
    off();
    run('b');
    expect(heard).toHaveBeenCalledTimes(2);
    expect(tab.listeners.size).toBe(0);
  });

  it('a card\'s run is up only while it is its own and has not stopped', () => {
    run('a');
    run('b', true);
    expect(cardRunIsUp('7', 'a')).toBe(true);
    expect(cardRunIsUp('7', 'b')).toBe(false);
    expect(cardRunIsUp('7', 'c')).toBe(false);
  });
});
