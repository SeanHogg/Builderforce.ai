import { describe, expect, it } from 'vitest';
import { bindingNames, callbackOf } from './bindings.js';
import { bracketPairs } from './brackets.js';
import { matchClose, matchOpen } from './files.js';

describe('bindingNames', () => {
    const names = (text: string): string[] => bindingNames(text).map((b) => b.name);

    it.each([
        ['const { items: rows, id }', ['rows', 'id']],
        ['[, { rows: list }, ...rest]', ['list', 'rest']],
        ['{ rows = list(a, b), [key(x)]: value, a: { b: [c] } }', ['rows', 'value', 'c']],
        ['a: Map<string, X>, b?: (x: Y) => void, c = d < e, f', ['a', 'b', 'c', 'f']],
        ['m = new Map<string, X>(ys), n', ['m', 'n']],
        ['this: Foo, x', ['x']],
        ['i = 0, n = xs.length; i < n', ['i', 'n']],
        ['x of xs', ['x']],
        ['', []],
    ])('regression: %s', (text, expected) => {
        expect(names(text)).toEqual(expected);
    });

    it('says where each name is, and whether a pattern holds it', () => {
        expect(bindingNames('a, { b }')).toEqual([{ name: 'a', at: 0, nested: false }, { name: 'b', at: 5, nested: true }]);
    });

    it('survives unbalanced text', () => {
        expect(names('{ a, [b')).toEqual(['a']);
        expect(names(') a')).toEqual([]);
    });
});

describe('callbackOf', () => {
    const read = (args: string): [string, string] | undefined => {
        const callback = callbackOf(args);
        return callback && [callback.params, args.slice(callback.body)];
    };

    it('reads the parameters and the body of an arrow or a function', () => {
        expect(read('x => x.id')).toEqual(['x', 'x.id']);
        expect(read('async ({ a = f() }, i): Promise<X> => { g(); }')).toEqual(['{ a = f() }, i', '{ g(); }']);
        expect(read('function named(x) { g(); }')).toEqual(['x', '{ g(); }']);
    });

    it('is undefined for anything else', () => {
        expect(read('Boolean')).toBeUndefined();
        expect(read('(a, b), c')).toBeUndefined();
        expect(read('')).toBeUndefined();
    });
});

describe('bracketPairs', () => {
    it.each(['f(a[0], { b: (c) })', '(]) [x]', '((a) [b', '{ ( } ) [ ]', '))((', ''])('pairs what matchClose and matchOpen pair: %s', (text) => {
        const pairs = bracketPairs(text);
        for (let i = 0; i < text.length; i++) {
            const expected = /[([{]/.test(text[i]!) ? matchClose(text, i) : /[)\]}]/.test(text[i]!) ? matchOpen(text, i) : -1;
            expect([i, pairs[i]]).toEqual([i, expected]);
        }
    });
});
