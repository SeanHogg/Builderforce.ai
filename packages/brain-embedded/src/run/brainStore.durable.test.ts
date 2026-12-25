/**
 * regression: the Brain's run store keeps no state (`durable: false`). A Brain run is one continuous loop in one process, and its
 * live state is returned in the outcome, so the kernel takes no checkpoint at a yielded tick and only the terminal settle saves.
 * The transcript still reaches the cell row by row (`appended`).
 */
import { describe, expect, it, vi } from 'vitest';
import type { RunCell } from '../runStore/runCell';
import { brainRunStorePort } from './brainStore';

describe('brainRunStorePort', () => {
  it('regression: declares that it keeps nothing, and still appends the transcript to the cell', () => {
    const cell = { transcript: [] as unknown[] } as unknown as RunCell;
    const toolRowAppended = vi.fn();
    const store = brainRunStorePort(cell, { toolRowAppended });
    expect(store.durable).toBe(false);
    expect(store.load()).toBeUndefined();
    store.appended?.({ role: 'user', content: 'hello' });
    expect(cell.transcript).toHaveLength(1);
  });
});
