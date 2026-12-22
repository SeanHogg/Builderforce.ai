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

    it('keeps chat, agents and replay, and rejects a broken one', () => {
        expect(parseViewSpec({
            title: 't', view: 'map', chat: { id: '7', watch: true }, agents: { ids: ['bob'], focus: 'bob' }, replay: { mode: 'range', from: 'a', to: 'b' },
        })).toEqual({
            title: 't', view: 'map', pieces: [], chat: { id: '7', watch: true }, agents: { ids: ['bob'], focus: 'bob' }, replay: { mode: 'range', from: 'a', to: 'b' },
        });
        expect(parseViewSpec({ title: 't', view: 'map', chat: '9', agents: ['ada'], replay: { mode: 'live' } })).toEqual({
            title: 't', view: 'map', pieces: [], chat: '9', agents: ['ada'], replay: { mode: 'live' },
        });
        expect(parseViewSpec({ title: 't', view: 'map', replay: { mode: 'rewind' } })).toBeUndefined();
        expect(parseViewSpec({ title: 't', view: 'map', chat: { watch: true } })).toBeUndefined();
    });

    it('regression: Data is a view an agent can ask for (the tables and their links, mockup VIEWS)', () => {
        expect(parseViewSpec({ title: 't', view: 'data' })).toEqual({ title: 't', view: 'data', pieces: [] });
    });
});
