import { afterEach, describe, expect, it, vi } from 'vitest';
import { activeRunFor, activeRuns, publishActiveRun, subscribeActiveRuns, withdrawActiveRun } from './activeRun';
import { environmentRegistry } from './environmentRegistry';
import type { RunSession } from './runTarget';

const session = () => ({ services: () => [], onState: () => () => undefined, stopped: () => false }) as unknown as RunSession;
const publish = (projectId: string, siteId?: string) => {
  const run = session();
  publishActiveRun({ projectId, ...(siteId && { siteId }), session: run, declined: [], blueprint: null });
  return run;
};

afterEach(() => { for (const run of activeRuns()) withdrawActiveRun(run.projectId, run.session); });

describe('the runs this tab holds', () => {
  it('regression: two cards of one project keep a run each, and neither answers for the other', () => {
    const a = publish('7', 'a');
    const b = publish('7', 'b');
    expect(activeRunFor('7', 'a')?.session).toBe(a);
    expect(activeRunFor('7', 'b')?.session).toBe(b);
    expect(activeRunFor('7', 'c')).toBeUndefined();
    withdrawActiveRun('7', b);
    expect(activeRunFor('7', 'a')?.session).toBe(a);
    expect(activeRunFor('7', 'b')).toBeUndefined();
  });

  it('without a card, the project answers with its latest run', () => {
    const a = publish('7', 'a');
    const b = publish('7', 'b');
    expect(activeRunFor('7')?.session).toBe(b);
    withdrawActiveRun('7', b);
    expect(activeRunFor('7')?.session).toBe(a);
  });

  it('a run that names no card answers for any card of its project', () => {
    const run = publish('7');
    expect(activeRunFor('7', 'a')?.session).toBe(run);
    expect(activeRunFor('8', 'a')).toBeUndefined();
  });

  it('a new run of a card replaces that card\'s earlier one, and the earlier one withdraws nothing', () => {
    const old = publish('7', 'a');
    const next = publish('7', 'a');
    const heard = vi.fn();
    const off = subscribeActiveRuns(heard);
    withdrawActiveRun('7', old);
    off();
    expect(heard).not.toHaveBeenCalled();
    expect(activeRuns().map((run) => run.session)).toEqual([next]);
  });

  it('regression: a run published again under its card is one run, and is never gone in between', () => {
    const run = publish('7');
    const held: unknown[] = [];
    const off = subscribeActiveRuns(() => held.push(activeRunFor('7', 'a')?.session));
    publishActiveRun({ projectId: '7', siteId: 'a', session: run, declined: [], blueprint: null });
    off();
    expect(held).toEqual([run]);
    expect(activeRuns().map(({ siteId }) => siteId)).toEqual(['a']);
    expect(activeRunFor('7', 'b')).toBeUndefined();
  });

  it('regression: each card\'s run is an environment of its own', () => {
    publish('7', 'a');
    publish('7', 'b');
    publish('8');
    expect(environmentRegistry.list().map((env) => env.key)).toEqual(['7:a', '7:b', '8']);
  });
});
