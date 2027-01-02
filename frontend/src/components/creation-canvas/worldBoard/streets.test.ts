import { expect, it } from 'vitest';
import type { CreationFlowNode } from '../CreationNode';
import { streetBetween, streetOf } from './streets';

const node = (id: string, title: string, data: object = { kind: 'note' }) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { title, ...data } }) as unknown as CreationFlowNode;
const NODES = [node('a', 'Brief'), node('b', 'Draft'), node('s', 'Decide', { kind: 'flowStep', stepKind: 'branch' })];

it('is found whichever way it goes, and the last one made where there are several', () => {
  const edges = [{ id: '1', source: 'a', target: 'b' }, { id: '2', source: 'b', target: 'a' }, { id: '3', source: 'a', target: 's' }];
  expect(streetBetween(edges, 'a', 'b')?.id).toBe('2');
  expect(streetBetween(edges, 's', 'a')?.id).toBe('3');
  expect(streetBetween(edges, 'b', 's')).toBeUndefined();
});

it('says which two it joins and what may be done to it', () => {
  expect(streetOf({ id: '1', source: 'a', target: 'b', label: 'feeds' }, NODES)).toEqual({ id: '1', from: 'Brief', to: 'Draft', name: 'feeds', wayOut: false, reversible: true });
  expect(streetOf({ id: '2', source: 's', target: 'a', label: 'true' }, NODES)).toMatchObject({ name: 'true', wayOut: true, reversible: false });
  expect(streetOf({ id: '3', source: 'a', target: 's' }, NODES)).toMatchObject({ name: '', wayOut: false, reversible: false });
});
