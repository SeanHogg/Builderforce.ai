import { describe, expect, it } from 'vitest';
import type { MergeItem } from './canvasBoardTypes';
import type { CreationFlowNode } from './CreationNode';
import { declareChosenRooms, defaultMergeChoice } from './mergeRooms';

const building = { schemaVersion: 3, layout: 'custom', levels: [{ id: 'up' }], furniture: [] };
const flat = { schemaVersion: 2, layout: 'custom', furniture: [] };
const node = (id: string, kind: string, roomDesign?: unknown) =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: id, ...(roomDesign ? { roomDesign } : {}) } }) as unknown as CreationFlowNode;
const item = (source: CreationFlowNode, target: CreationFlowNode | null, choice?: MergeItem['choice']): MergeItem =>
  ({ key: source.id, source, target, choice: choice ?? defaultMergeChoice({ source, target }) });

describe('a branch\'s rooms in a merge', () => {
  it('regression: the parent\'s version 3 room is offered over the branch\'s version 2 one', () => {
    expect(defaultMergeChoice({ source: node('b', 'room', flat), target: node('p', 'room', building) })).toBe('parent');
  });

  it('everything else still starts on the branch', () => {
    expect(defaultMergeChoice({ source: node('b', 'room', building), target: node('p', 'room', flat) })).toBe('branch');
    expect(defaultMergeChoice({ source: node('b', 'room', flat), target: null })).toBe('branch');
    expect(defaultMergeChoice({ source: node('b', 'note'), target: node('p', 'note') })).toBe('branch');
  });

  it('regression: only a lower room the person chose is declared', () => {
    const lower = (target: string, choice?: MergeItem['choice']) => item(node(`b-${target}`, 'room', flat), node(target, 'room', building), choice);
    const items = [lower('chosen', 'branch'), lower('kept'), item(node('b', 'room', flat), node('same', 'room', flat))];
    const objects = ['chosen', 'kept', 'same', 'parent-only'].map((id) => ({ id, kind: 'room' }));
    expect(declareChosenRooms(items, objects)).toEqual([{ id: 'chosen', kind: 'room', roomSchema: 3 }, ...objects.slice(1)]);
  });
});
