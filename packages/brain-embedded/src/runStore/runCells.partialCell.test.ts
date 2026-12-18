/**
 * `emit` / `pushTrace` on a cell that carries only what a gate touches. The snapshot's optional keys
 * (`workflow`, `children`, `paused`) were read unguarded (`c.workflow.length`, `c.children.length`,
 * `c.pause.paused`), so every gate that traces onto such a cell threw "Cannot read properties of
 * undefined (reading 'length')" from `emit`; inside `shipGatePreflight` that throw was caught and
 * turned into a ship-gate REFUSAL.
 */
import { describe, expect, it } from 'vitest';
import type { BrainTraceEvent } from '../brainTriage';
import type { RunCell } from './runCell';
import { emit, pushTrace } from './runCells';

const partialCell = (): RunCell => ({ trace: [], runTraceFrom: 0, listeners: new Set(), snapshot: null }) as unknown as RunCell;

const step: BrainTraceEvent = { ts: 't', category: 'message', label: 'ship.review_round', args: {} } as BrainTraceEvent;

describe('emit on a cell without the optional snapshot members', () => {
  it('regression: pushTrace on a cell with no workflow / children / pause publishes a snapshot instead of throwing', () => {
    const c = partialCell();
    expect(() => pushTrace(c, step)).not.toThrow();
    expect(c.trace).toEqual([step]);
    expect(c.snapshot).toMatchObject({ hasTrace: true, trace: [step] });
    expect(c.snapshot).not.toHaveProperty('workflow');
    expect(c.snapshot).not.toHaveProperty('children');
    expect(c.snapshot).not.toHaveProperty('paused');
  });

  it('regression: the optional keys still appear when the cell carries them', () => {
    const c = Object.assign(partialCell(), {
      workflow: [step],
      children: [{ runId: 'child-1' }],
      pause: { paused: true, pausedAt: 5 },
    }) as unknown as RunCell;
    let notified = 0;
    c.listeners.add(() => notified++);
    emit(c);
    expect(notified).toBe(1);
    expect(c.snapshot).toMatchObject({ workflow: [step], children: [{ runId: 'child-1' }], paused: true, pausedAt: 5 });
  });
});
