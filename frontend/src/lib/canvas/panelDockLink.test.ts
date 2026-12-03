import { afterEach, describe, expect, it } from 'vitest';
import {
  brainAnchorStart,
  getBrainDockLive,
  publishBrainDockLive,
  setPanelAnchored,
} from './panelDockLink';

describe('brainAnchorStart', () => {
  const left = { side: 'left', width: 330, right: 372.4 } as const;

  it('is the dock\'s right edge when a board is open and the Brain is docked left', () => {
    expect(brainAnchorStart(left, true)).toBe('372px');
  });

  it('is null with no board, no dock, or a right-docked dock', () => {
    expect(brainAnchorStart(left, false)).toBeNull();
    expect(brainAnchorStart(null, true)).toBeNull();
    expect(brainAnchorStart({ side: 'right', width: 330, right: 1200 }, true)).toBeNull();
  });
});

describe('the dock registry', () => {
  const a = Symbol('a');
  const b = Symbol('b');
  afterEach(() => {
    publishBrainDockLive(a, null);
    publishBrainDockLive(b, null);
    setPanelAnchored(false);
  });

  it('reports the latest dock and survives another dock unmounting', () => {
    publishBrainDockLive(a, { side: 'left', width: 300, right: 300 });
    publishBrainDockLive(b, { side: 'left', width: 400, right: 400 });
    expect(getBrainDockLive()?.width).toBe(400);
    // A board kept behind the visible one unmounts — the other dock's geometry stays.
    publishBrainDockLive(a, null);
    expect(getBrainDockLive()?.width).toBe(400);
    publishBrainDockLive(b, null);
    expect(getBrainDockLive()).toBeNull();
  });

  it('regression: a hidden board\'s dock (right 0) cannot win the latest slot', () => {
    publishBrainDockLive(a, { side: 'left', width: 300, right: 372 });
    // The kept board behind it is not laid out: measured right is 0.
    publishBrainDockLive(b, { side: 'left', width: 330, right: 0 });
    expect(getBrainDockLive()?.right).toBe(372);
  });

  it('regression: a dock that stops being laid out is withdrawn, not kept at its old edge', () => {
    publishBrainDockLive(a, { side: 'left', width: 300, right: 372 });
    publishBrainDockLive(a, { side: 'left', width: 300, right: 0 });
    expect(getBrainDockLive()).toBeNull();
  });

  it('a board going off screen withdraws, so the board still on screen is reported', () => {
    publishBrainDockLive(a, { side: 'left', width: 300, right: 372 });
    publishBrainDockLive(b, { side: 'left', width: 330, right: 402 });
    publishBrainDockLive(b, null);
    expect(getBrainDockLive()?.right).toBe(372);
  });

  it('follows a live width change from the same dock', () => {
    publishBrainDockLive(a, { side: 'left', width: 300, right: 300 });
    publishBrainDockLive(a, { side: 'left', width: 520, right: 520 });
    expect(getBrainDockLive()?.right).toBe(520);
  });
});
