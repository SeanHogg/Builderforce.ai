/** Each diagram's floor, as the layout table places it: the numbers the one nested function gave before the table replaced it. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import type { DiagramId } from '../../surface/diagrams/catalog';
import type { Diagram, DiagramNode } from '../../surface/diagrams/model';
import { placeDiagram } from './diagramPlacement';

const node = (id: string, more: Partial<DiagramNode> = {}): DiagramNode => ({ id, kind: 'class', label: id, ...more });
const place = (id: DiagramId, nodes: DiagramNode[], edges: Diagram['edges'] = []) => placeDiagram({ id, model: { nodes, edges } }, L, 1).placement;
const spots = ({ position }: ReturnType<typeof place>, count: number) => Array.from({ length: count }, (_, i) => [position[i * 3], position[i * 3 + 2]]);

describe('regression: every diagram stands where it stood', () => {
    it('a plain diagram is a square grid, and a flow runs in rows of twelve', () => {
        const nodes = Array.from({ length: 13 }, (_, i) => node(`n${i}`));
        expect(spots(place('classDiagram', nodes), 5)).toEqual([[54, 54], [154, 54], [254, 54], [354, 54], [54, 154]]);
        expect(spots(place('flowchart', nodes), 13).slice(-2)).toEqual([[1154, 54], [54, 154]]);
    });

    it('a sequence gives every message a row of its own, numbered, above the lifelines', () => {
        const placement = place('sequenceDiagram', [node('a'), node('b')], [{ from: 'a', to: 'b', kind: 'calls', label: 'ask' }]);
        expect(spots(placement, 2)).toEqual([[54, 54], [154, 54]]);
        expect(placement.captions!.map(({ text, position, role }) => [text, position, role])).toEqual([['1', [29, 10, 90], 'step'], ['ask', [104, 9, 90], undefined]]);
        expect([placement.bounds.max[0], placement.bounds.max[2]]).toEqual([208, 216]);
    });

    it('measured time runs along the floor, and a strategy map has its two axes', () => {
        const timing = place('timingDiagram', [node('a', { x: 10 }), node('b', { x: 30 })]);
        expect(spots(timing, 2).map(([x]) => x)).toEqual([54, 704]);
        expect(timing.captions!.map(({ text, position }) => [text, position])).toEqual([['10', [54, 1, 27]], ['30', [704, 1, 27]]]);
        const map = place('wardley', [node('a', { x: 0.5, y: 0.25 })]);
        expect(spots(map, 1)).toEqual([[379, 414]]);
        expect([map.bounds.max[0], map.bounds.max[2]]).toEqual([774, 594]);
    });

    it('a group is a lane with its own ground and name', () => {
        const placement = place('bpmnProcess', [node('a1', { group: 'A' }), node('b1', { group: 'B' }), node('a2', { group: 'A' })]);
        expect(spots(placement, 3)).toEqual([[54, 54], [54, 194], [154, 54]]);
        expect(placement.planes!.slice(1).map(({ min, max }) => [min, max])).toEqual([[[24, 0.1, 20], [184, 0.1, 84]], [[24, 0.1, 160], [84, 0.1, 224]]]);
        expect(placement.captions!.map(({ text }) => text)).toEqual(['A', 'B']);
    });

    it('notation is the diagram\'s own: a numbered message, a relationship as a mark', () => {
        const edges = [{ from: 'a', to: 'b', kind: 'calls', label: 'ask' }];
        expect(place('communicationDiagram', [node('a'), node('b')], edges).captions!.map(({ text }) => text)).toEqual(['1. ask']);
        expect(place('erdChen', [node('a'), node('b')], edges).labels.map(({ text }) => text)).toEqual(['a', 'b', 'ask']);
    });
});

it('regression: grounds for many groups read each node a fixed number of times, not once per group', () => {
    const readsFor = (count: number) => {
        let reads = 0;
        const nodes = Array.from({ length: count }, (_, i) => Object.defineProperty(node(`n${i}`), 'group', { get: () => { reads += 1; return `g${i}`; } }));
        place('classDiagram', nodes);
        return reads;
    };
    const small = readsFor(10);
    expect(small).toBeLessThanOrEqual(10 * 5);
    expect([readsFor(30), readsFor(100)]).toEqual([small * 3, small * 10]);
});
