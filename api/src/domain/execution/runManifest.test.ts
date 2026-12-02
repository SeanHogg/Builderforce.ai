/**
 * RunManifest (AE-03) — the transition table is the ONLY source of legal edges.
 * Every (from, to) pair is derived by iterating the table, never hand-picked, so
 * an edge added to or removed from the table is covered automatically.
 */
import { describe, expect, it } from 'vitest';
import {
  canTransitionRun,
  InvalidTicketTransitionError,
  RUN_LIFECYCLE_TRANSITIONS,
  RUN_LIFECYCLES,
  RunManifest,
  type RunLifecycle,
  type RunManifestProps,
} from './runManifest';

const base: RunManifestProps = {
  id: 'run-1',
  tenantId: 1,
  boardId: 'b-1',
  taskId: 9,
  currentSwimlaneId: 'sl-1',
  lifecycle: 'queued',
  currentWorkflowId: null,
  awaitingWorkflowId: null,
  stageHistory: null,
  error: null,
};
const at = (lifecycle: RunLifecycle) => RunManifest.of({ ...base, lifecycle });

const allPairs = RUN_LIFECYCLES.flatMap((from) => RUN_LIFECYCLES.map((to) => [from, to] as const));
const legal = allPairs.filter(([from, to]) => RUN_LIFECYCLE_TRANSITIONS[from].includes(to));
const illegal = allPairs.filter(([from, to]) => !RUN_LIFECYCLE_TRANSITIONS[from].includes(to));

describe('RunManifest transition table', () => {
  it('partitions every (from, to) pair into legal or illegal', () => {
    expect(legal.length + illegal.length).toBe(RUN_LIFECYCLES.length ** 2);
    expect(legal.length).toBeGreaterThan(0);
  });

  it.each(illegal)('illegal %s -> %s throws InvalidTicketTransitionError', (from, to) => {
    let caught: unknown;
    try {
      at(from).transition(to);
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(InvalidTicketTransitionError);
    expect(caught).toMatchObject({ from, to });
    expect(canTransitionRun(from, to)).toBe(false);
  });

  it.each(legal)('legal %s -> %s lands in the target and leaves the source unchanged', (from, to) => {
    const source = at(from);
    expect(source.transition(to).lifecycle).toBe(to);
    expect(source.lifecycle).toBe(from);
    expect(canTransitionRun(from, to)).toBe(true);
  });

  it('a multi-step path throws on its first illegal edge', () => {
    // Derived: walk one legal edge out of queued, then take an edge its target forbids.
    const [first] = RUN_LIFECYCLE_TRANSITIONS.queued;
    const forbidden = RUN_LIFECYCLES.find((s) => !RUN_LIFECYCLE_TRANSITIONS[first!].includes(s))!;
    expect(() => at('queued').transition(first!, forbidden)).toThrow(
      new InvalidTicketTransitionError(first!, forbidden),
    );
  });

  it('a lifecycle outside the table has no edges', () => {
    const unknown = RunManifest.of({ ...base, lifecycle: 'archived' });
    for (const to of RUN_LIFECYCLES) {
      expect(() => unknown.transition(to)).toThrow(InvalidTicketTransitionError);
    }
    expect(canTransitionRun('toString' as RunLifecycle, 'queued')).toBe(false);
  });
});
