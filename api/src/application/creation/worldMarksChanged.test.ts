import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOST_SESSION_MARKS, storedSessionMarksOf } from '@builderforce/creation-canvas-contract';

const listChanged = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('./worldSessionsVersion', () => ({ worldSessionsChanged: listChanged }));

import { buildPreview, type GraphObjectInput } from './creationGraphWriter';
import { worldMarksChanged } from './worldMarksChanged';

const env = {} as never;
const note = (x: number, title = 'Plan', id = 'a'): GraphObjectInput => ({ id, kind: 'note', content: { title }, canvasData: { x, y: 20, w: 300, h: 200 } });
/** The preview as the database gives it back. */
const stored = (...objects: GraphObjectInput[]): unknown => JSON.parse(JSON.stringify(buildPreview(objects)));
const write = (before: unknown, ...objects: GraphObjectInput[]) => worldMarksChanged(env, 7, before, storedSessionMarksOf(objects));

beforeEach(() => { listChanged.mockClear(); });

describe('worldMarksChanged', () => {
  it('regression: the World\'s lists are read again when an object is added, moved or gone, or stands for something else', async () => {
    await write(stored(), note(10));
    await write(stored(note(10)), note(90));
    await write(stored(note(10)));
    await write(stored(note(10)), { ...note(10), resourceType: 'project', resourceId: '1' });
    expect(listChanged.mock.calls).toEqual([[env, 7], [env, 7], [env, 7], [env, 7]]);
  });

  it('regression: a write that changes only words leaves them', async () => {
    await write(stored(note(10)), note(10, 'Another plan'));
    await write(null);
    expect(listChanged).not.toHaveBeenCalled();
  });

  it('regression: the same objects in another order leave them, also on a board of more than are told of', async () => {
    const [a, b] = [note(10), note(50, 'Plan', 'b')];
    await write(stored(a, b), b, a);
    await write({ objects: [{ kind: 'note', x: 9, y: 0 }, { kind: 'note', x: 1, y: 0 }] }, { id: 'a', kind: 'note', canvasData: { x: 1, y: 0 } }, { id: 'b', kind: 'note', canvasData: { x: 9, y: 0 } });
    const many = Array.from({ length: MOST_SESSION_MARKS + 10 }, (_, at) => note(at * 10, 'Plan', `o${at}`));
    await write(stored(...many), ...[...many].reverse());
    expect(listChanged).not.toHaveBeenCalled();
  });
});
