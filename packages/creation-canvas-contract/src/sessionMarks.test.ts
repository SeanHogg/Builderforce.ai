import { expect, it } from 'vitest';
import { MOST_SESSION_MARKS, readSessionMarkRefs, readSessionMarks, sessionMarksOf, shareOut, storedSessionMarksOf } from './sessionMarks.js';

it('regression: a board tells of the same objects however they come, also when it has more than it may tell of', () => {
  const objects = Array.from({ length: MOST_SESSION_MARKS + 20 }, (_, i) => ({ id: `o${String(i).padStart(3, '0')}`, kind: 'note', canvasData: { x: i, y: 0 } }));
  expect(sessionMarksOf([...objects].reverse())).toEqual(sessionMarksOf(objects));
  const [first, second, ...rest] = objects;
  expect(sessionMarksOf([second!, first!, ...rest])).toEqual(sessionMarksOf(objects));
});

it('stores the resources behind the marks, each once, and only of what has a mark', () => {
  const on = (id: string, kind: string, resourceType: string | null, resourceId: string | null) => ({ id, kind, resourceType, resourceId, canvasData: { x: 0, y: 0 } });
  const stored = storedSessionMarksOf([on('a', 'project', 'project', '1'), on('b', 'note', 'project', '1'), on('c', 'note', null, null), on('d', 'frame', 'task', '2')]);
  expect(stored.marks).toHaveLength(3);
  expect(stored.markRefs).toEqual([['project', '1']]);
  expect(readSessionMarkRefs(JSON.parse(JSON.stringify(stored)))).toEqual([['project', '1']]);
});

it('reads the resources of an older preview from its first objects, and says when a preview does not tell them', () => {
  expect(readSessionMarkRefs({ objects: [{ kind: 'task', resourceType: 'task', resourceId: '2' }, { kind: 'note' }, null] })).toEqual([['task', '2']]);
  for (const nothing of [null, 'x', {}]) expect(readSessionMarkRefs(nothing)).toEqual([]);
  for (const unsaid of [{ marks: [] }, { marks: [], markRefs: [['task']] }]) expect(readSessionMarkRefs(unsaid)).toBeNull();
});

it('regression: shared out, every list keeps some before any keeps many, and the same lists always give the same', () => {
  const lists = [[1, 2, 3, 4, 5, 6], [7], [8, 9, 10, 11], []];
  expect(shareOut(lists, 11)).toEqual(lists);
  expect(shareOut(lists, 8)).toEqual([[1, 2, 3, 4], [7], [8, 9, 10], []]);
  expect(shareOut(lists, 8)).toEqual(shareOut(lists, 8));
  expect(shareOut(lists, 2)).toEqual([[1], [7], [], []]);
  expect(shareOut(lists, 0).flat()).toEqual([]);
  const many = Array.from({ length: 500 }, () => Array.from({ length: MOST_SESSION_MARKS }, (_, i) => i));
  const shared = shareOut(many, 2000);
  expect(shared.every((list) => list.length === 4)).toBe(true);
});

it('marks every object that stands, with its own size or the usual one of its kind', () => {
  expect(sessionMarksOf([
    { kind: 'note', canvasData: { x: 10.4, y: -20, w: 300, h: 200 }, content: { title: 'Secret plan' } },
    { kind: 'chat', canvasData: { x: 0, y: 5 } },
    { kind: 'frame', canvasData: { x: 0, y: 0, w: 900, h: 900 } },
    { kind: 'drawing', canvasData: { x: 0, y: 0 } },
    { kind: 'note', canvasData: { x: 1, y: 1 }, content: { placementHidden: true } },
    { kind: 'note', canvasData: { x: 'nowhere', y: 1 } },
  ])).toEqual([['note', 10, -20, 300, 200], ['chat', 0, 5, 280, 300]]);
});

it('tells of no more than it may', () => {
  const objects = Array.from({ length: MOST_SESSION_MARKS + 5 }, (_, i) => ({ kind: 'note', canvasData: { x: i, y: 0 } }));
  expect(sessionMarksOf(objects)).toHaveLength(MOST_SESSION_MARKS);
  expect(readSessionMarks({ marks: [...sessionMarksOf(objects), ...sessionMarksOf(objects)] })).toHaveLength(MOST_SESSION_MARKS);
});

it('reads what was stored, leaves out what is no mark, and reads the first objects of an older preview', () => {
  const marks = sessionMarksOf([{ kind: 'note', canvasData: { x: 1, y: 2, w: 3, h: 4 } }]);
  expect(readSessionMarks(JSON.parse(JSON.stringify({ marks: [...marks, ['note', 'x', 1, 1, 1], null] })))).toEqual(marks);
  expect(readSessionMarks({ objects: [{ kind: 'note', x: 5, y: 6 }, { x: 1, y: 1 }, { kind: 'note', x: 'bad', y: 1 }, null] })).toEqual([['note', 5, 6, 260, 180]]);
  for (const nothing of [null, undefined, 'x', {}, { marks: 3 }]) expect(readSessionMarks(nothing)).toEqual([]);
});
