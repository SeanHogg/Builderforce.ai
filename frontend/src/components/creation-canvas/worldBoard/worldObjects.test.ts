import { describe, expect, it } from 'vitest';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { GROUND_PER_PX, boardToGround, groundCentreToBoard } from '@builderforce/knowledge-graph-view';
import type { CreationFlowNode } from '../CreationNode';
import { cardResizeChange, groundEdges, groundObjectOf, stepOutletsOf } from './worldObjects';

const node = (data: Record<string, unknown>, at = { x: 120, y: -40 }, size = { width: 300, height: 200 }) =>
  ({ id: 'n1', type: 'creation', position: at, ...size, data: { title: 'One', ...data } }) as unknown as CreationFlowNode;
const same = (colour: string) => colour;

describe('a board object on the World\'s ground', () => {
  it('regression: stands where the board has it, and its place leads back to the same stored pixels', () => {
    const { object } = groundObjectOf(node({ kind: 'note' }), same)!;
    expect(object).toMatchObject({ ...boardToGround({ x: 270, y: 60 }), width: 300 * GROUND_PER_PX, depth: 200 * GROUND_PER_PX });
    expect(groundCentreToBoard(object, { width: 300, height: 200 })).toEqual({ x: 120, y: -40 });
  });

  it('regression: says what kind it is, which decides the model it stands as', () => {
    expect(groundObjectOf(node({ kind: 'chart' }), same)!.object.kind).toBe('chart');
  });

  it('regression: carries the name of its System when it keeps one', () => {
    expect(groundObjectOf(node({ kind: 'note', systemName: 'Launch' }), same)!.object.systemName).toBe('Launch');
    expect(groundObjectOf(node({ kind: 'note' }), same)!.object).not.toHaveProperty('systemName');
  });

  it('has no placement without a position, so the World gives it a slot of its own', () => {
    expect(groundObjectOf({ id: 'n1', data: { kind: 'note', title: 'One' } } as unknown as CreationFlowNode, same)).toBeNull();
  });

  it('says what may be changed: a locked object, a frame, and a put-away frame that keeps its size', () => {
    expect(groundObjectOf(node({ kind: 'note', placementLocked: true }), same)!.object.locked).toBe(true);
    expect(groundObjectOf(node({ kind: 'frame' }), same)).toMatchObject({ landmark: 'frame', object: { resizable: expect.any(Object) } });
    expect(groundObjectOf(node({ kind: 'frame', frameCollapsed: true }), same)!.object.resizable).toBeUndefined();
  });

  it('regression: a frame is resized from all its sides, and a put-away one says it must be opened first', () => {
    expect(groundObjectOf(node({ kind: 'frame' }), same)!.object.resizable!.allSides).toBe(true);
    expect(groundObjectOf(node({ kind: 'note' }), same)!.object.resizable!.allSides).toBeUndefined();
    expect(groundObjectOf(node({ kind: 'frame', frameCollapsed: true }), same)!.object.collapsed).toBe(true);
  });

  it('regression: an object an agent asked to remove carries the question until it is answered', () => {
    const asked = (data: Record<string, unknown>) => groundObjectOf(node({ kind: 'note', ...data }), same, (agent) => `${agent} asks`)!.object.waiting;
    expect(asked({ pendingRemoval: { by: 'content', name: 'Content agent', at: '2026-12-13T00:00:00.000Z' } })).toBe('Content agent asks');
    expect(asked({})).toBeUndefined();
  });

  it('lays a drawing down as its marks, measured from its centre', () => {
    const drawn = node({ kind: 'drawing', strokes: [{ id: 's', tool: 'pen', points: [{ x: 0, y: 0 }, { x: 300, y: 200 }], stroke: '#ff0000', strokeWidth: 10 }] });
    const { object, landmark } = groundObjectOf(drawn, same)!;
    expect(landmark).toBe('ink');
    expect(object.ink).toHaveLength(1);
    expect(object.ink![0]).toMatchObject({ colour: '#ff0000', opacity: 1 });
    expect(object.ink![0]!.points[0]!.x).toBeCloseTo(-150 * GROUND_PER_PX);
    expect(object.ink![0]!.points[1]!.z).toBeCloseTo(100 * GROUND_PER_PX);
  });

  it('regression: the words written in a mixed drawing are among its marks, and a drawing of words only is still a card', () => {
    const words = { id: 't', tool: 'text', text: 'Ship it', points: [{ x: 150, y: 100 }], stroke: '#00ff00', strokeWidth: 4 };
    const line = { id: 's', tool: 'pen', points: [{ x: 0, y: 0 }, { x: 300, y: 200 }], stroke: '#ff0000', strokeWidth: 10 };
    const { object, landmark } = groundObjectOf(node({ kind: 'drawing', strokes: [line, words] }), same)!;
    expect(landmark).toBe('ink');
    expect(object.ink).toHaveLength(2);
    expect(object.ink![1]).toMatchObject({ colour: '#00ff00', points: [{ x: 0, z: 0 }], text: { words: 'Ship it', height: 20 * GROUND_PER_PX } });
    const only = groundObjectOf(node({ kind: 'drawing', strokes: [words] }), same)!;
    expect(only.landmark).toBeUndefined();
    expect(only.object.ink).toBeUndefined();
  });

  it('regression: a hidden object on show among the hidden ones says so', () => {
    expect(groundObjectOf(node({ kind: 'note', placementHidden: true }), same)!.object.hidden).toBe(true);
    expect(groundObjectOf(node({ kind: 'note' }), same)!.object.hidden).toBeUndefined();
  });

  it('regression: a drawing is resized with its marks, below the smallest card, and a locked one is not', () => {
    const marks = { kind: 'drawing', drawingWidth: 300, drawingHeight: 156, strokes: [{ id: 's', tool: 'pen', points: [{ x: 8, y: 8 }, { x: 292, y: 148 }], stroke: '#ff0000', strokeWidth: 10 }] };
    const drawn = { ...node(marks), width: undefined, height: undefined, style: { width: 300, height: 200 } } as CreationFlowNode;
    expect(groundObjectOf(drawn, same)!.object.resizable).toEqual({ width: 24 * GROUND_PER_PX, depth: 68 * GROUND_PER_PX });
    expect(cardResizeChange(drawn, { width: 150, height: 122 })).toMatchObject({ type: 'replace', item: {
      id: 'n1', position: { x: 120, y: -40 }, style: { width: 150, height: 122 },
      data: { drawingWidth: 150, drawingHeight: 78, strokes: [{ id: 's', strokeWidth: 10, points: [{ x: 4, y: 4 }, { x: 146, y: 74 }] }] },
    } });
    expect(cardResizeChange(drawn, { width: 1, height: 1 })).toMatchObject({ item: { style: { width: 24, height: 68 } } });
    expect(cardResizeChange(node({ ...marks, placementLocked: true }), { width: 150, height: 122 })).toBeNull();
  });

  it('offers each way out of a step that decides, and one unnamed way out of every other object', () => {
    expect(stepOutletsOf(node({ kind: 'flowStep', stepKind: 'branch' }))).toEqual([{ id: 'outlet:true', name: 'true' }, { id: 'outlet:false', name: 'false' }]);
    expect(stepOutletsOf(node({ kind: 'flowStep', stepKind: 'agent' }))).toBeNull();
    expect(stepOutletsOf(node({ kind: 'note' }))).toBeNull();
  });

  it('regression: a connection shows the label that is stored, which a workflow run reads', () => {
    const edges = [
      { id: 'e1', source: 'a', target: 'b', label: 'false', style: { strokeWidth: 3.5 } },
      { id: 'e2', source: 'b', target: 'c' },
    ] as unknown as Edge[];
    expect(groundEdges(edges)).toEqual([
      { id: 'e1', from: 'object:a', to: 'object:b', label: 'false', strong: true },
      { id: 'e2', from: 'object:b', to: 'object:c', label: '' },
    ]);
  });

  it('regression: a connection is drawn in the style it is stored with', () => {
    const styled = (connectionStyle: unknown) => groundEdges([{ id: 'e', source: 'a', target: 'b', data: { connectionStyle } }] as unknown as Edge[])[0];
    expect(styled({ line: 'dashed', ends: 'both', router: 'straight' })).toMatchObject({ dash: 'dashed', ends: 'both', straight: true });
    expect(styled({ line: 'solid', ends: 'arrow', router: 'smoothstep' })).toEqual({ id: 'e', from: 'object:a', to: 'object:b', label: '' });
  });

  it('regression: a connection recedes only when both its ends are out of what is being read', () => {
    const edges = [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'b', target: 'c' }] as unknown as Edge[];
    expect(groundEdges(edges, new Set(['a', 'b'])).map((edge) => edge.faint)).toEqual([true, undefined]);
  });
});
