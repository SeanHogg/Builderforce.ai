import { describe, expect, it } from 'vitest';
import { decodeViewSpec, encodeViewSpec, parseViewSpec, type ViewSpec } from './viewSpec.js';

const SPEC: ViewSpec = { title: 'Qui possède ✓', view: 'heat', colourBy: 'churn', line: 3, highlight: ['a'], dimOthers: true, height: 'loc', pieces: [] };

describe('ViewSpec', () => {
    it('round-trips through a link, defaulting pieces and dropping unknown keys', () => {
        expect(decodeViewSpec(encodeViewSpec(SPEC))).toEqual(SPEC);
        expect(parseViewSpec({ title: 't', view: 'map', evil: 1 })).toEqual({ title: 't', view: 'map', pieces: [] });
    });

    it('rejects invalid input without throwing', () => {
        for (const bad of [null, {}, { title: '', view: 'map' }, { title: 't', view: 'nope' }, { title: 't', view: 'map', line: 0 },
            { title: 't', view: 'map', highlight: [1] }, { title: 't', view: 'map', height: 'x' }, { title: 't', view: 'map', say: 'a'.repeat(513) }]) {
            expect(parseViewSpec(bad)).toBeUndefined();
        }
        expect(decodeViewSpec('{nope')).toBeUndefined();
    });
});
