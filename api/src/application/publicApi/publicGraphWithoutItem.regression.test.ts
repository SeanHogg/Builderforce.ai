/** regression: an integration that deletes an item leaves the name of its System with the System. */
import { expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { publicGraphWithoutItem, type PublicBoardRow } from './publicCanvasBoardService';

const board = { id: '22222222-2222-4222-8222-222222222222' } as PublicBoardRow;
const graph = {
  objects: ['a', 'b', 'c'].map((id) => ({ id, kind: 'note', content: { title: id, ...(id === 'a' && { systemName: 'Orders' }) } })),
  connections: [{ id: 'e1', sourceObjectId: 'a', targetObjectId: 'b' }, { id: 'e2', sourceObjectId: 'b', targetObjectId: 'c' }],
};
const namesOf = ({ objects }: { objects: ReadonlyArray<{ id: string; content?: unknown }> }) => objects.map(({ id, content }) => [id, (content as { systemName?: string }).systemName]);

it('hands it to the next object, past one somebody is editing, and takes the item\'s connections', async () => {
  const held = { id: 'b', content: {}, lockedBy: 'olive', lockExpiresAt: new Date(Date.now() + 60_000) };
  const free = await publicGraphWithoutItem(fakeDb([[]]) as never, board, graph, graph.objects[0]!);
  expect(namesOf(free)).toEqual([['b', 'Orders'], ['c', undefined]]);
  expect(free.connections.map(({ id }) => id)).toEqual(['e2']);
  expect(namesOf(await publicGraphWithoutItem(fakeDb([[held]]) as never, board, graph, graph.objects[0]!))).toEqual([['b', undefined], ['c', 'Orders']]);
});
