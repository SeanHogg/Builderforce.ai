import { afterEach, describe, expect, it } from 'vitest';
import { dropRun, getRunStoreSize, resetBrainRunStore, setPendingRunTurn, subscribeRun } from '../brainRunStore';
import { getCell } from './runCells';

afterEach(() => resetBrainRunStore());

describe('dropRun', () => {
  it('removes an idle, unobserved run cell', () => {
    getCell('canvas-test:a:1');
    expect(getRunStoreSize()).toBe(1);
    expect(dropRun('canvas-test:a:1')).toBe(true);
    expect(getRunStoreSize()).toBe(0);
  });

  it('is a no-op for a key that has no cell', () => {
    expect(dropRun('canvas-test:none')).toBe(false);
  });

  it('keeps a run that is still running, or that a view is subscribed to', () => {
    getCell('canvas-test:live').running = true;
    expect(dropRun('canvas-test:live')).toBe(false);
    getCell('canvas-test:watched');
    const unsubscribe = subscribeRun('canvas-test:watched', () => undefined);
    expect(dropRun('canvas-test:watched')).toBe(false);
    unsubscribe();
    expect(dropRun('canvas-test:watched')).toBe(true);
  });

  it('regression: a one-shot key dropped after its run leaves no transcript for the next run of the same agent', () => {
    getCell('canvas-test:agent:1');
    setPendingRunTurn('canvas-test:agent:1', { text: 'first' });
    dropRun('canvas-test:agent:1');
    expect(getRunStoreSize()).toBe(0);
  });
});
