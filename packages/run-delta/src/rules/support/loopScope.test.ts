import { describe, expect, it } from 'vitest';
import { innermostEnclosing } from './iteration.js';
import { arrowBodies, freeNames } from './loopScope.js';

describe('freeNames', () => {
    it('is the identifiers that are not property reads, a spread operand included', () => {
        expect(freeNames('[...ys, a.b.c].map((y) => y.id)')).toEqual(['ys', 'a', 'y']);
        expect(freeNames('Object.keys(this.items)')).toEqual(['this']);
        expect(freeNames('[1, 2]')).toEqual([]);
    });
});

describe('arrowBodies', () => {
    const bodies = (text: string): string[] => arrowBodies(text).map((b) => text.slice(b.from, b.to));

    it('ends an expression body at its comma, semicolon or closer, and a block body at its brace', () => {
        expect(bodies('f((x) => x + 1, 2);')).toEqual(['x + 1']);
        expect(bodies('const f = () => g(a, b); h();')).toEqual(['g(a, b)']);
        expect(bodies('on(() => { a(); b(); }); c();')).toEqual(['{ a(); b(); }']);
    });

    it('closes nested bodies inside out, and survives unbalanced text', () => {
        expect(bodies('(a) => (b) => a + b;')).toEqual(['a + b', '(b) => a + b']);
        expect(bodies(')) => ] {')).toHaveLength(1);
    });
});

describe('innermostEnclosing', () => {
    const outer = { from: 0, to: 100 }, inner = { from: 10, to: 50 };

    it('gives each item its innermost wholly containing span, and none outside every span', () => {
        const a = { offset: 20, to: 30 }, b = { offset: 60, to: 70 }, c = { offset: 40, to: 60 }, d = { offset: 100, to: 110 };
        const found = innermostEnclosing([a, b, c, d], [inner, outer]);
        expect([a, b, c, d].map((item) => found.get(item))).toEqual([inner, outer, outer, undefined]);
    });

    it('orders spans that open together widest first', () => {
        const wide = { from: 0, to: 40 }, narrow = { from: 0, to: 20 }, item = { offset: 5, to: 10 };
        expect(innermostEnclosing([item], [narrow, wide]).get(item)).toBe(narrow);
    });
});
