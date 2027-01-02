import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { timeline: { list: api.list } } }));

import { mergedMessagesOf } from '@builderforce/creation-canvas-contract';
import { fetchTimelineTail, mergeTimelineTail, timelineCursor, timelineOfStore } from './canvasTimelineTail';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';

const msg = (clientMessageId: string, id?: number, body = clientMessageId): CanvasTimelineMessage => ({
  clientMessageId, id, body, messageRole: 'assistant', createdAt: '2026-10-17T00:00:00.000Z',
});

/** A `timeline.changed` frame reads only the rows past the newest id held, not the whole transcript. */
describe('canvas timeline tail', () => {
  beforeEach(() => { api.list.mockReset(); });

  it('uses the highest server id held as the cursor, ignoring optimistic rows', () => {
    expect(timelineCursor([])).toBe(0);
    expect(timelineCursor([msg('a', 4), msg('b'), msg('c', 9), msg('d', 7)])).toBe(9);
  });

  it('replaces an optimistic echo in place and appends the rest', () => {
    const held = [msg('a', 1), msg('mine')];
    const merged = mergeTimelineTail(held, [msg('mine', 2, 'saved'), msg('theirs', 3)]);
    expect(merged.map((m) => [m.clientMessageId, m.id])).toEqual([['a', 1], ['mine', 2], ['theirs', 3]]);
    expect(merged[1]!.body).toBe('saved');
  });

  it('keeps the same array when nothing arrived', () => {
    const held = [msg('a', 1)];
    expect(mergeTimelineTail(held, [])).toBe(held);
  });

  it('asks after the cursor and follows hasMore', async () => {
    api.list
      .mockResolvedValueOnce({ messages: [msg('b', 6)], lastId: 6, hasMore: true })
      .mockResolvedValueOnce({ messages: [msg('c', 7)], lastId: 7, hasMore: false });
    const rows = await fetchTimelineTail('s1', 5);
    expect(api.list).toHaveBeenNthCalledWith(1, 's1', 5);
    expect(api.list).toHaveBeenNthCalledWith(2, 's1', 6);
    expect(rows.map((m) => m.id)).toEqual([6, 7]);
  });
});

/** A read-in shows the conversation as the stored board has it. Stored rows have no server id. */
describe('the transcript of the stored board on screen', () => {
  const copy = `${mergedMessagesOf('m1')}0`;
  const shown = (rows: readonly CanvasTimelineMessage[]) => rows.map((m) => [m.clientMessageId, m.id]);

  it('regression: what a merge put between two messages stands between them, and the live tail then neither repeats nor skips one', () => {
    const merged = timelineOfStore([msg('a', 1), msg('b', 2)], [msg('a'), msg(copy), msg('b')]);
    expect(shown(merged)).toEqual([['a', 1], [copy, undefined], ['b', 2]]);
    expect(timelineCursor(merged)).toBe(2);
    // The merge gave `b` a new id, after the copy's.
    const tailed = mergeTimelineTail(merged, [msg(copy, 3), msg('b', 4), msg('c', 5)]);
    expect(shown(tailed)).toEqual([['a', 1], [copy, 3], ['b', 4], ['c', 5]]);
  });

  it('regression: a copy the live tail put last moves to its place', () => {
    expect(shown(timelineOfStore([msg('a', 1), msg('b', 4), msg(copy, 3)], [msg('a'), msg(copy), msg('b')]))).toEqual([['a', 1], [copy, 3], ['b', 4]]);
  });

  it('regression: after the merge is undone its copies are gone, with or without a server id', () => {
    for (const id of [undefined, 3]) expect(shown(timelineOfStore([msg('a', 1), msg(copy, id), msg('b', 4)], [msg('a'), msg('b')]))).toEqual([['a', 1], ['b', 4]]);
  });

  it('regression: an unsent message stays, and so does one the live tail read before the store had it', () => {
    expect(shown(timelineOfStore([msg('a', 1), msg('theirs', 2), msg('mine')], [msg('a'), msg(copy)]))).toEqual([['a', 1], [copy, undefined], ['theirs', 2], ['mine', undefined]]);
  });
});
