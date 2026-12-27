import { expect, it } from 'vitest';
import { makeCell } from './runCell';
import { recordTranscriptAnchors } from './runFoldMarker';

it('consumes repeated messages in order and preserves old anchors and the earliest missing id', () => {
  const cell = makeCell();
  const user = (content: string) => ({ role: 'user' as const, content });
  cell.transcript = ['same', 'old', 'same', 'end'].map(user);
  cell.transcriptAnchors = [{ index: 0, id: 1 }];
  recordTranscriptAnchors(cell, {
    seed: ['same', 'same', 'old', 'same', 'end'].map(user),
    seedIds: [2, 3, 5, 4, 6],
  });
  expect(cell.transcriptAnchors).toEqual([{ index: 0, id: 1 }, { index: 2, id: 3 }, { index: 3, id: 6 }]);
  expect(cell.unseenFromId).toBe(4);
});
