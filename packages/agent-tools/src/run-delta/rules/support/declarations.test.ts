import { describe, expect, it } from 'vitest';
import { filePairs } from './files.js';
import { isArrayPath, isArrayValue } from './arrayOrigin.js';
import { declarationAt, namesOf, pathOf } from './declarations.js';
import { arrowBodies, type Block } from './functions.js';

const viewOf = (text: string) => {
    const input = { changed: [{ path: 'src/a.ts' }], before: new Map(), after: new Map([['src/a.ts', { path: 'src/a.ts', text }]]) };
    return [...filePairs(input as unknown as Parameters<typeof filePairs>[0])][0]!.after!;
};

describe('namesOf', () => {
    const used = (text: string): string[] => {
        const { assigned, changed, queried } = namesOf(viewOf(text));
        const paths = (index: ReadonlyMap<string, unknown>): string => [...index.keys()].sort().join(' ');
        return [paths(assigned), paths(changed), paths(queried)];
    };

    it.each([
        ['a = 1; b += 2; c++; --d; e ??= f;', ['a b c d e', '', '']],
        ['a === b; c <= d; e => f; g >= h;', ['', '', '']],
        ['a?.b!.push(1); this.#q.shift(); [...c.splice(0, 1)];', ['', 'a.b c this.#q', '']],
        ['a[k] = 1; b![k] += 2; c.d.length = 0; e[k];', ['c.d.length', 'a b c.d', '']],
        ['m.get(k); s?.has(k); f().has(k);', ['', '', 'm s']],
        ['[a, { b: c.d }] = f(); ({ e, ...g } = h());', ['a c.d e g', '', '']],
    ])('regression: %s', (text, expected) => {
        expect(used(text)).toEqual(expected);
    });

    it('spells a path without whitespace, `?.` or `!`', () => {
        expect(pathOf('a ?. b!\n  .c!')).toBe('a.b.c');
    });
});

describe('declarationAt', () => {
    it('regression: a catch parameter is declared in its own block only', () => {
        const text = 'try { f(); } catch (e) { use(e); } use(e);';
        expect(declarationAt(viewOf(text), 'e', text.indexOf('use(e)') + 4)?.offset).toBe(text.indexOf('(e)') + 1);
        expect(declarationAt(viewOf(text), 'e', text.lastIndexOf('use(e)') + 4)).toBeUndefined();
    });
});

describe('arrowBodies', () => {
    it('regression: a bracket with no partner loses no function body around or after it', () => {
        const braced = (text: string): string[] => arrowBodies(text).map((b) => text.slice(b.from, b.to));
        expect(braced('on(function () { x(/\\)/); }); on(() => { y(); });')).toEqual(['{ x(/\\)/); }', '{ y(); }']);
        expect(braced('function f() { x(/[(]/); } function g() { y(); }')).toEqual(['{ x(/[(]/); }', '{ y(); }']);
    });

    it.each([
        'case f(x): try { a(); } catch { }', 'case (1): try { a(); } finally { }', 'case f(1): do { a(); } while (b);',
        'case f(1): outer: { a(); }', 'case f(1): default: { a(); }', 'case f(1): case 2: { a(); }', 'case f(1): return { a };',
        'case f(1): const { a } = b;',
    ])('regression: `%s` holds no function body', (text) => {
        expect(arrowBodies(text)).toEqual([]);
    });

    it.each(['tryResult', 'Doc', 'do$x', 'returnType', 'x is Foo', 'Promise<A | B>', 'T extends U ? V : W'])('regression: `: %s` is still a return type', (type) => {
        const text = `function f(x): ${type} { a(); }`;
        expect(arrowBodies(text).map((b) => text.slice(b.from, b.to))).toEqual(['{ a(); }']);
    });

    it('gives every brace block, with what a catch binds', () => {
        const blocks: Block[] = [], text = 'if (a) { b(); } try { } catch (e) { }';
        arrowBodies(text, blocks);
        expect(blocks.map((b) => [text.slice(b.from, b.to), b.params && text.slice(b.params.from, b.params.to)]))
            .toEqual([['{ b(); }', undefined], ['{ }', undefined], ['{ }', 'e']]);
    });
});

describe('isArrayValue', () => {
    it.each(['[]', '[a, b[0]]', '[] as string[]', 'new Array<X>(3)', 'Array.from(xs)', 'Object.keys(o)', 'xs.map((x) => x.id)'])('regression: %s is an array', (expr) => {
        expect(isArrayValue(expr)).toBe(true);
    });

    it.each(['names[0]', '[a][0]', "'  '", 'Array.from(xs).join(s)', 'xs.slice(1)', 'load()', ''])('regression: %s is not known to be one', (expr) => {
        expect(isArrayValue(expr)).toBe(false);
    });
});

describe('isArrayPath', () => {
    it.each([
        ['let a; a = [];', 'a', true],
        ['let a = names[0];', 'a', false],
        ['function f(a: string[]) {}', 'a', true],
        ['const s = { rows: [], name: n };', 's.rows', true],
        ['const s = { rows: [], name: n };', 's.name', false],
        ['class A {\n  private readonly rows: Row[];\n}', 'this.rows', true],
        ['class A {\n  rows = s;\n}', 'this.rows', false],
    ])('regression: in `%s`, %s: %s', (text, path, expected) => {
        const at = path === 'a' && text.startsWith('function') ? text.indexOf('{}') : text.length - 1;
        expect(isArrayPath(viewOf(text), path, at)).toBe(expected);
    });
});
