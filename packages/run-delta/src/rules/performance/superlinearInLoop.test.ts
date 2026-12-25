import { describe, expect, it } from 'vitest';
import { computeRunDelta } from '../../engine/computeRunDelta.js';
import { defaultDimensionRegistry } from '../../registry/dimensions.js';
import { fixture, type Files } from '../../testing/fixturePorts.js';

/** The fresh `superlinear-in-loop` findings a run introduces, as `loop>call:name`. */
async function introduced(before: Files, after: Files): Promise<unknown[]> {
    const { input, ports } = fixture(before, after);
    const delta = await computeRunDelta(input, defaultDimensionRegistry(), ports);
    return delta.dimensions.flatMap((d) => d.findings)
        .filter((f) => f.ruleId === 'superlinear-in-loop' && f.lineage === 'introduced')
        .map((f) => `${f.severity} ${f.params['key']}`);
}

const HITS: Array<[string, string, string]> = [
    ['a sort of an outer collection', 'for (const x of xs) { ys.sort(); use(x, ys[0]); }', 'for-of>sort:ys'],
    ['a sorted copy in a map callback', 'const r = xs.map((x) => use(x, [...ys].sort((a, b) => a - b)));', 'map>sort:ys'],
    ['a sorted copy as an inner loop header', 'for (const x of xs) { for (const y of [...ys.keys()].sort()) use(x, y); }', 'for-of>sort:ys'],
    ['toSorted in an index loop', 'for (let i = 0; i < xs.length; i++) { const top = ys.toSorted()[i]; use(top); }', 'for-index>sort:ys'],
    ['an array copied to append', 'let acc = []; for (const x of xs) { acc = [...acc, x]; }', 'for-of>copy:acc'],
    ['an array copied to append in a while loop', 'let acc = []; while (more()) { acc = [...acc, next()]; }', 'while>copy:acc'],
    ['an object copied to add a key', 'let acc = {}; for (const x of xs) { acc = { ...acc, [x.id]: x }; }', 'for-of>copy:acc'],
    ['a reduce that spreads an array', 'const r = xs.reduce((acc, x) => [...acc, x.id], []);', 'reduce>copy:acc'],
    ['a reduce that spreads an object', 'const r = xs.reduce((acc, x) => ({ ...acc, [x.id]: x }), {});', 'reduce>copy:acc'],
    ['a reduce that merges objects', 'const r = xs.reduce((acc, x) => ({ ...acc, ...x.map }), {});', 'reduce>copy:acc'],
    ['an array concat', 'let acc = []; for (const x of xs) { acc = acc.concat(x); }', 'for-of>copy:acc'],
    ['a queue drained with shift', 'while (queue.length > 0) { const x = queue.shift(); use(x); }', 'while>drain:queue'],
    ['a queue drained in the loop header', 'let x; while ((x = queue.shift())) { use(x); }', 'while>drain:queue'],
    ['a queue drained with splice', 'while (queue.length) { use(queue.splice(0, 1)); }', 'while>drain:queue'],
    ['a lookup set rebuilt per element', 'for (const x of xs) { const seen = new Set(ys); if (seen.has(x)) use(x); }', 'for-of>rebuild:ys'],
    ['a lookup map rebuilt and queried on the spot', 'xs.forEach((x) => use(new Map(ys.map((y) => [y.id, y])).get(x)));', 'forEach>rebuild:ys'],
];

const MISSES: Array<[string, string]> = [
    ['a sort of the element', 'for (const x of xs) { x.tags.sort(); }'],
    ['a sorted copy of the element', 'const r = xs.map((x) => [...x.tags].sort());'],
    ['a sort of a collection read through the element', 'for (const x of xs) { const rows = byId[x]; rows.sort(); }'],
    ['an element\'s row sorted by index', 'for (let i = 0; i < rows.length; i++) { rows[i].sort(); }'],
    ['a comparator that reads the element', 'for (const x of xs) { use([...ys].sort((a, b) => x.rank(a) - x.rank(b))); }'],
    ['a sort outside the loop', 'ys.sort(); for (const x of xs) { use(x, ys); }'],
    ['a constant collection', "const KINDS = ['a', 'b']; for (const x of xs) { use(x, [...KINDS].sort()); }"],
    ['a literal collection', "const kinds = ['b', 'a']; for (const x of xs) { use(x, kinds.toSorted()); }"],
    ['a loop over a literal', "for (const k of ['a', 'b']) { ys.sort(); use(k); }"],
    ['a loop bounded by a constant', 'for (let i = 0; i < 3; i++) { acc = [...acc, i]; }'],
    ['a call whose result is unknown', 'for (const x of xs) { use(x, load().sort()); }'],
    ['a sort that returns', 'for (const x of xs) { if (x.done) return [...ys].sort(); }'],
    ['a sort that breaks', 'for (const x of xs) { if (x.done) { ys.sort(); break; } }'],
    ['a nested handler', 'const r = xs.map((x) => ({ x, open: () => ys.sort() }));'],
    ['an accumulator pushed to', 'const acc = []; for (const x of xs) { acc.push(x); }'],
    ['a copy into another name', 'for (const x of xs) { const next = [...base, x]; use(next); }'],
    ['an accumulator of the inner element', 'for (const x of xs) { let own = []; own = [...own, x]; use(own); }'],
    ['a fixed-shape reduce', 'const r = xs.reduce((acc, x) => ({ ...acc, total: acc.total + x }), { total: 0 });'],
    ['a fixed-shape record merge', 'let out = {}; for (const x of xs) { out = { ...out, ...parse(x) }; }'],
    ['a copy kept to a window', 'let acc = []; for (const x of xs) { acc = [...acc, x].slice(-5); }'],
    ['a string concat', "let s = ''; for (const x of xs) { s = s.concat(x); }"],
    ['a string search', "for (const x of xs) { if (text.includes(x) || text.indexOf(x) > 0) use(x); }"],
    ['a sliding window', 'for (const x of xs) { recent.push(x); if (recent.length > LIMIT) recent.shift(); }'],
    ['a shift outside a loop', 'const first = queue.shift();'],
    ['a set copied to be changed', 'for (const x of xs) { const next = new Set(seen); next.add(x); if (next.has(y)) visit(next); }'],
    ['a set handed on', 'for (const x of xs) { visit(x, new Set(seen)); }'],
    ['a set of the element', 'for (const x of xs) { const tags = new Set(x.tags); if (tags.has(t)) use(x); }'],
    ['an empty set', 'for (const x of xs) { const seen = new Set(); if (seen.has(x)) use(x); }'],
    ['a pattern in a string or comment', "for (const x of xs) { use(x, 'ys.sort()'); /* ys.sort() */ }"],
];

const inFunction = (body: string): string => `export function f(xs, ys, queue) {\n  ${body}\n}\n`;
const EMPTY: Files = { 'src/a.ts': 'export {};\n' };

describe('superlinear-in-loop', () => {
    it.each(HITS)('regression: reports %s', async (_name, body, key) => {
        expect(await introduced(EMPTY, { 'src/a.ts': inFunction(body) })).toEqual([`info ${key}`]);
    });

    it.each(MISSES)('regression: does not report %s', async (_name, body) => {
        expect(await introduced(EMPTY, { 'src/a.ts': inFunction(body) })).toEqual([]);
    });

    it('regression: a test file is not reported, and neither is what was there before the run', async () => {
        const body = inFunction('for (const x of xs) { ys.sort(); use(x); }');
        expect(await introduced({ 'src/a.test.ts': 'export {};\n' }, { 'src/a.test.ts': body })).toEqual([]);
        expect(await introduced({ 'src/a.ts': body }, { 'src/a.ts': `// moved\n${body}` })).toEqual([]);
    });
});
