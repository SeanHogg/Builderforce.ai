import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { placeDiagram } from '../host/diagramPlacement';
import { markTargets } from '../interaction/targets';
import { toneIndex } from '../tones';
import { DASH_UNTESTED } from '../types';
import { partKey, partOfKey, placeParts, type PartRoom } from './partsPlacement';

const room = (id: string, over: Partial<PartRoom> = {}): PartRoom =>
    ({ part: { id, icon: 'text', filled: true }, name: id, detail: '', enterable: false, verdict: null, says: '', ...over });

describe('the parts of an object, as rooms', () => {
    it('regression: every part stands, in the same few draw batches however many there are', () => {
        const few = placeParts([room('a')], 'Mail', 1), many = placeParts(Array.from({ length: 60 }, (_, i) => room(`p${i}`)), 'Mail', 1);
        expect(many.marks.keys).toHaveLength(60);
        expect(many.marks.batches.length).toBe(few.marks.batches.length);
        expect(many.placement.links).toHaveLength(few.placement.links.length);
        const at = new Set(many.marks.keys.map((_, i) => `${many.placement.position[i * 3]},${many.placement.position[i * 3 + 2]}`));
        expect(at.size).toBe(60);
    });

    it('a broken rule colours its part and is said aloud', () => {
        const { paint, marks } = placeParts([room('a', { verdict: 'fail', says: 'Needs fixing' }), room('b')], 'Mail', 1);
        expect(paint.tone[0]).toBe(toneIndex('violation'));
        expect(paint.tone[1]).not.toBe(paint.tone[0]);
        expect(marks.tooltip[0]).toContain('Needs fixing');
    });

    it('a part with an inside is offered as one to enter, a leaf as one to open', () => {
        const { placement } = placeParts([room('a', { enterable: true }), room('b')], 'Mail', 1);
        expect(markTargets(placement, 1).map(({ key, kind }) => [partOfKey(key), kind])).toEqual([['a', 'partRoom'], ['b', 'part']]);
        expect(partOfKey(partKey('field:subject'))).toBe('field:subject');
    });

    it('an object with nothing in it is still a floor', () => {
        const { placement } = placeParts([], 'Mail', 1);
        expect(placement.bounds.max.every((n) => Number.isFinite(n) && n >= 0)).toBe(true);
    });
});

describe('the flow in the one sequence diagram', () => {
    const nodes = ['a', 'b'].map((id) => ({ id, kind: 'participant', label: id }));
    const edge = { from: 'a', to: 'b', kind: 'sends', label: 'sends' };
    const dashes = (edges: object[], lit?: number) =>
        [...placeDiagram({ id: 'sequenceDiagram', model: { nodes, edges: edges as never } }, L, 1, lit).placement.links[0]!.dash];

    it('regression: only a hop marked as not measured is dashed; a code sequence, which says nothing of it, is as before', () => {
        expect(dashes([{ ...edge, measured: false }])).toContain(DASH_UNTESTED);
        expect(dashes([{ ...edge, measured: true }])).toEqual(dashes([edge]));
        expect(dashes([edge])).not.toContain(DASH_UNTESTED);
    });

    it('the chosen step changes its line and nothing else', () => {
        const plain = placeDiagram({ id: 'sequenceDiagram', model: { nodes, edges: [edge, edge] } }, L, 1);
        const lit = placeDiagram({ id: 'sequenceDiagram', model: { nodes, edges: [edge, edge] } }, L, 1, 1);
        expect(lit.marks.keys).toEqual(plain.marks.keys);
        expect(lit.placement.captions).toEqual(plain.placement.captions);
        expect(lit.placement.links[0]!.tone).not.toEqual(plain.placement.links[0]!.tone);
    });
});
