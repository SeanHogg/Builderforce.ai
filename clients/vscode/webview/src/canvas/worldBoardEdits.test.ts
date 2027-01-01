import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

import { SAVE_DELAY_MS, createBoardEdits, type ObjectPatch } from './worldBoardEdits';

const patch = (value: Record<string, unknown>) => value as ObjectPatch;

describe('an object changed from inside the World', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('regression: shows at once, is saved once after the typing stops, and leaves when the board is read again', async () => {
    const save = vi.fn(async () => undefined), saved = vi.fn();
    const edits = createBoardEdits(save, saved);
    edits.edit('mail', patch({ offer: '2' }));
    edits.edit('mail', patch({ offer: '20%' }));
    expect(edits.state().fields.mail).toEqual({ offer: '20%' });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    expect(save.mock.calls).toEqual([['mail', { offer: '20%' }]]);
    expect(saved).toHaveBeenCalledOnce();
    edits.reread();
    expect(edits.state().fields).toEqual({});
  });

  it('regression: a failed save keeps what was typed, says so, and is sent again on Retry', async () => {
    const save = vi.fn(async () => undefined);
    save.mockRejectedValueOnce(new Error('offline'));
    const edits = createBoardEdits(save, vi.fn());
    edits.edit('mail', patch({ offer: '20%' }));
    await edits.flush();
    expect(edits.state().failed.has('mail')).toBe(true);
    edits.reread();
    expect(edits.state().fields.mail).toEqual({ offer: '20%' });
    edits.retry('mail');
    await edits.flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(edits.state().failed.size).toBe(0);
  });
});
