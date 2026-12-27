import { describe, expect, it } from 'vitest';
import { computeRunDelta } from '../../engine/computeRunDelta.js';
import { defaultDimensionRegistry } from '../../registry/dimensions.js';
import { fixture, type Files } from '../../testing/fixturePorts.js';
import { superlinearInLoop } from './superlinearInLoop.js';

/** The fresh `superlinear-in-loop` findings a run introduces, as `loop>call:name`. */
async function introduced(before: Files, after: Files): Promise<unknown[]> {
    const { input, ports } = fixture(before, after);
    const delta = await computeRunDelta(input, defaultDimensionRegistry(), ports);
    return delta.dimensions.flatMap((d) => d.findings)
        .filter((f) => f.ruleId === 'superlinear-in-loop' && f.lineage === 'introduced')
        .map((f) => `${f.severity} ${f.params['key']}`);
}

const input = (text: string) => ({
    changed: [{ path: 'src/a.ts' }], before: new Map(), after: new Map([['src/a.ts', { path: 'src/a.ts', text }]]),
}) as unknown as Parameters<typeof superlinearInLoop.derive>[0];

/**
 * The characters `run` copies out of strings and the elements it puts on lists (a bracket matcher puts every bracket it
 * passes on its stack): a count of its reading work that does not depend on the machine.
 */
function workDone(run: () => void): number {
    const slice = String.prototype.slice, push = Array.prototype.push;
    let read = 0;
    Array.prototype.push = function (this: unknown[], ...items: unknown[]): number {
        read += items.length;
        return push.apply(this, items);
    };
    String.prototype.slice = function (this: string, from?: number, to?: number): string {
        const cut = slice.call(this, from, to);
        read += cut.length;
        return cut;
    };
    try { run(); } finally { String.prototype.slice = slice; Array.prototype.push = push; }
    return read;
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
    ['a queue drained with shift', 'while (queue.length > 0) { const x = queue.shift(); queue.push(...x.kids); }', 'while>drain:queue'],
    ['a queue drained in the loop header', 'let x; while ((x = queue.shift())) { queue.push(...x.kids); }', 'while>drain:queue'],
    ['a queue drained with splice', 'while (queue.length) { const [x] = queue.splice(0, 1); queue.push(...x.kids); }', 'while>drain:queue'],
    ['a lookup set rebuilt per element', 'for (const x of xs) { const seen = new Set(ys); if (seen.has(x)) use(x); }', 'for-of>rebuild:ys'],
    ['a lookup map rebuilt and queried on the spot', 'xs.forEach((x) => use(new Map(ys.map((y) => [y.id, y])).get(x)));', 'forEach>rebuild:ys'],
];

const MISSES: Array<[string, string]> = [
    ['a sort of the element', 'for (const x of xs) { x.tags.sort(); }'],
    ['a sorted copy of the element', 'const r = xs.map((x) => [...x.tags].sort());'],
    ['a sort of a collection read through the element', 'for (const x of xs) { const rows = byId[x]; rows.sort(); }'],
    ['an element\'s row sorted by index', 'for (let i = 0; i < rows.length; i++) { rows[i].sort(); }'],
    ['a comparator that reads the element', 'for (const x of xs) { use([...ys].sort((a, b) => x.rank(a) - x.rank(b))); }'],
    ['a sort in a `while`, left out on purpose', 'while (more()) { ys.sort(); }'],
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

/** One review finding each: a body that must be reported, its key, and the body beside it that must not be. */
const PAIRS: Array<[string, string, string, string]> = [
    ['H1: a receiver read through a non-null `!`', 'for (const k of order) { use(k, byAgent!.rows.slice().sort(cmp)); }', 'for-of>sort:byAgent',
        'for (const k of order) { const g = byAgent.get(k)!.slice().sort(cmp); use(g); }'],
    ['H1: an indexed receiver before a `!`', 'for (const k of order) { use(k, rows[0]!.items.sort()); }', 'for-of>sort:rows',
        'for (const k of order) { use(rows[k]!.items.sort()); }'],
    ['H2: a renamed loop variable', 'for (const { rows: items } of groups) { rows.sort(); use(items); }', 'for-of>sort:rows',
        'for (const { items: rows } of groups) { rows.sort(); }'],
    ['H2: a renamed callback parameter', 'return groups.map(({ rows: items }) => use(items, [...rows].sort()));', 'map>sort:rows',
        'return groups.map(({ items: rows }) => [...rows].sort());'],
    ['H2: a name renamed inside an array pattern', 'for (const [, { list: rows }] of m) { use(rows, list.sort()); }', 'for-of>sort:list',
        'for (const [, { rows: list }] of m) { list.sort(); }'],
    ['H2: a default value that calls', 'return groups.map(({ kids = rows() }) => use(kids, rows.sort()));', 'map>sort:rows',
        'return groups.map(({ rows = list() }) => rows.sort());'],
    ['H2: a name destructured in the body', 'const { rows } = load(); for (const x of xs) { const { rows: g } = x; use(g, rows.sort()); }', 'for-of>sort:rows',
        'for (const x of xs) { const { before: rows } = load(x); use(new Map(rows.map((r) => [r.key, r])).get(x)); }'],
    ['H3: a bracket inside a regex literal', 'for (const l of xs) { if (/\\(/.test(l)) use(l, ys.sort()); }', 'for-of>sort:ys',
        'for (const l of xs) { if (/\\(/.test(l)) use(l); }\n  use(ys.sort());'],
    ['H3: a bracket class inside a regex literal', 'for (const l of xs) { const m = /^\\[T:([^\\]]+)\\]/.exec(l); use(m, [...ys].sort()); }', 'for-of>sort:ys',
        'for (const l of xs) { const m = /^\\[T:([^\\]]+)\\]/.exec(l); use(m); }\n  use([...ys].sort());'],
    ['H5: a queue the loop also fills', 'while (queue.length) { const n = queue.shift(); for (const c of n.kids) queue.push(c); }', 'while>drain:queue',
        'const args = process.argv.slice(2); while (args.length) { const a = args.shift(); use(a); }'],
    ['H5: a front read outside a condition', 'while (queue.length) { const n = queue[0]; queue.shift(); queue.push(...n.kids); }', 'while>drain:queue',
        'for (const x of xs) { times.push(x); if (times[0] < x - windowMs) times.shift(); }'],
    ['H5: a queue emptied while it is over budget', 'while (more()) { entries.push(next()); bytes -= entries.shift().size; }', 'while>drain:entries',
        'while (bytes > maxBytes && entries.length > 0) { bytes -= entries.shift().size; }'],
    ['M1: a throw that may not follow', 'for (const x of xs) { const known = [...names].sort(); if (!ok(x)) throw new Error(known[0]); }', 'for-of>sort:names',
        'for (const x of xs) { if (!ok(x)) { const known = [...names].sort();\n throw new Error(known[0]); } }'],
    ['M1: a return two statements later', 'for (const x of xs) { const s = [...ys].sort(); log(s); if (x.done) return s; }', 'for-of>sort:ys',
        'for (const x of xs) { if (x.done) { const s = [...ys].sort(); log(s); return s; } }'],
    ['M1: an exit from the block around', 'for (const x of xs) { if (x.a) { ys.sort(); } use(x); }', 'for-of>sort:ys',
        'for (const x of xs) { if (x.a) { ys.sort(); } use(x); break; }'],
    ['M1: a break that only leaves a switch', "for (const x of xs) { switch (x.k) { case 'a': ys.sort(); break; default: return; } }", 'for-of>sort:ys',
        "for (const x of xs) { switch (x.k) { case 'a': ys.sort(); return; default: use(x); } }"],
    ['M2: work kept with `??=`', 'let sorted; for (const x of xs) { sorted = [...ys].sort(); use(sorted, x); }', 'for-of>sort:ys',
        'let sorted; for (const x of xs) { sorted ??= [...ys].sort(); use(sorted, x); }'],
    ['M2: work kept behind a guard', 'let sorted; for (const x of xs) { if (!x.on) sorted = [...ys].sort(); use(sorted, x); }', 'for-of>sort:ys',
        'let sorted; for (const x of xs) { if (!sorted) sorted = [...ys].sort(); use(sorted, x); }'],
    ['M3: a reduce that merges into a record', 'return cs.reduce((v, c) => ({ ...v, ...c.patch }), {} as Patch);', 'reduce>copy:v',
        'return cs.reduce((v, c) => ({ ...v, ...c.patch }), node);'],
    ['M3: a reduce that spreads a choice of literals', 'return cs.reduce((v, c) => ({ ...v, ...c.a }), {});', 'reduce>copy:v',
        'return cs.reduce((v, c) => ({ ...v, ...(c.a ? { a: c.a } : {}) }), {});'],
    ['M4: a bound held in a constant', 'const tries = xs.count(); for (let i = 0; i < tries; i++) { errs = [...errs, i]; }', 'for>copy:errs',
        'const maxTries = 3; for (let i = 0; i < maxTries; i++) { errs = [...errs, i]; }'],
    ['M4: a countdown', 'for (let i = n; i > 0; i--) { errs = [...errs, i]; }', 'for>copy:errs',
        'for (let i = 3; i > 0; i--) { errs = [...errs, i]; }'],
    ['M4: a range of constant length', 'for (const i of Array.from({ length: n })) { ys.sort(); use(i); }', 'for-of>sort:ys',
        'for (const i of Array.from({ length: 3 })) { ys.sort(); use(i); }'],
    ['M5: a collection the loop pushes to', 'for (const x of xs) { zs.push(x); ys.sort(); }', 'for-of>sort:ys',
        'for (const x of xs) { ys.push(x); ys.sort(); }'],
    ['M5: a property the loop assigns', 'for (const x of xs) { state.name = x.name; state.rows.sort(); }', 'for-of>sort:state',
        'for (const x of xs) { state.rows = x.rows; state.rows.sort(); }'],
    ['M5: a bounded best-of list', 'const top = load(); for (const x of xs) { use(x, top.sort()); }', 'for-of>sort:top',
        'const top = []; for (const x of xs) { if (top.length < 3 || x > top[2]) { top.push(x); top.sort(); if (top.length > 3) top.pop(); } }'],
    ['M6: a function expression', 'xs.forEach(function (x) { ys.sort(); use(x); });', 'forEach>sort:ys',
        'for (const x of xs) { reg[x] = function () { ys.sort(); }; }'],
    ['M6: an object method', 'return xs.map((x) => ({ x, top: ys.sort()[0] }));', 'map>sort:ys',
        'return xs.map((x) => ({ x, open() { ys.sort(); } }));'],
    ['M7: `length !== 0`', 'while (queue.length !== 0) { queue.push(...queue.shift().kids); }', 'while>drain:queue',
        'for (const x of xs) { recent.push(x); if (recent.length === MAX) recent.shift(); }'],
    ['M7: `length >= 1`', 'while (queue.length >= 1) { queue.push(...queue.shift().kids); }', 'while>drain:queue',
        'for (const x of xs) { recent.push(x); if (recent.length >= 5) recent.shift(); }'],
    ['M7: a reduce with type arguments', 'return xs.reduce<Record<string, X>>((acc, x) => { return { ...acc, [x.id]: x }; }, {});', 'reduce>copy:acc',
        'return xs.reduce<Totals>((acc, x) => { return { ...acc, total: acc.total + x }; }, { total: 0 });'],
    ['M7: a lookup map with type arguments', 'for (const x of xs) { const m = new Map<string, () => void>(ys.map((y) => [y.id, y])); use(m.get(x)); }', 'for-of>rebuild:ys',
        'for (const x of xs) { const m = new Map<string, () => void>(x.ys.map((y) => [y.id, y])); use(m.get(x)); }'],
    ['M7: an array copied to prepend', 'let acc = []; for (const x of xs) { acc = [x, ...acc]; }', 'for-of>copy:acc',
        'for (const x of xs) { const path = [x, ...base]; use(path); }'],
    ['M7: an unshift per element', 'const acc = []; for (const x of xs) { acc.unshift(x); }', 'for-of>prepend:acc',
        'const recent = []; for (const x of xs) { recent.unshift(x); if (recent.length > LIMIT) recent.pop(); }'],
    ['M7: an unshift the loop header does not limit', 'const asks = []; for (let i = 0; i < xs.length; i++) { asks.unshift(xs[i]); }', 'for-index>prepend:asks',
        'const asks = []; for (let i = xs.length - 1; i >= 0 && asks.length < MAX; i--) { asks.unshift(xs[i]); }'],
    ['M7: an Object.assign copy', 'let acc = {}; for (const x of xs) { acc = Object.assign({}, acc, { [x.id]: x }); }', 'for-of>copy:acc',
        'let acc = {}; for (const x of xs) { acc = Object.assign({}, acc, { last: x }); }'],
    ['M7: an optional call', 'for (const x of xs) { use(x, ys?.sort()); }', 'for-of>sort:ys',
        'for (const x of xs) { use(x, x.tags?.sort()); }'],
    ['Low: a sort by column name', 'for (const x of xs) { table.sort(byName); use(x); }', 'for-of>sort:table',
        "for (const x of xs) { table.sort('name'); use(x); }"],
    ['Low: text inside a regex literal', 'for (const x of xs) { use(/ys/, ys.sort()); }', 'for-of>sort:ys',
        'for (const x of xs) { use(x, /ys.sort()/); }'],
    ['a change through `?.` or `!.`', 'for (const x of xs) { ys.sort(); zs?.push(x); }', 'for-of>sort:ys',
        'for (const x of xs) { ys!.push(x); ys.sort(); }'],
    ['a queue filled through `!.`', 'while (queue.length) { const n = queue.shift(); queue!.push(...n.kids); }', 'while>drain:queue',
        'while (queue.length) { const n = queue.shift(); other!.push(...n.kids); }'],
    ['a list cut by its length', 'for (const x of xs) { acc.unshift(x); }', 'for-of>prepend:acc',
        'for (const x of xs) { acc.unshift(x); acc.length = 5; }'],
    ['a destructuring assignment', 'let rows = load(), n; for (const x of xs) { [n] = next(x); use(n, rows.sort()); }', 'for-of>sort:rows',
        'let rows, n; for (const x of xs) { ({ rows, n } = next(x)); use(n, rows.sort()); }'],
    ['a destructuring assignment to a property', 'for (const x of xs) { [state.n] = next(x); state.rows.sort(); }', 'for-of>sort:state',
        'for (const x of xs) { [state.rows] = next(x); state.rows.sort(); }'],
    ['a catch parameter', 'for (const x of xs) { try { x(); } catch (e) { use(e, ys.sort()); } }', 'for-of>sort:ys',
        'for (const x of xs) { try { x(); } catch ({ errors }) { errors.sort(); } }'],
    ['a window kept to a total', 'while (more()) { w.push(next()); if (ready) sum -= w.shift(); }', 'while>drain:w',
        'for (const x of xs) { w.push(x); sum += x; if (sum > cap) sum -= w.shift(); }'],
    ['a queue that is only checked for being empty', 'while (more()) { w.push(next()); if (w.length > 0) use(w.shift()); }', 'while>drain:w',
        'while (more()) { w.push(next()); if (sum > cap) { n--; sum -= w.shift(); } }'],
    ['a string concat whose first value holds a bracket', 'let s = load().map(id); for (const x of xs) { s = s.concat(x); }', 'for-of>copy:s',
        'let s = names[0]; for (const x of xs) { s = s.concat(x); }'],
    ['a reduce over strings', 'return xs.reduce((s, x) => s.concat(x.ids), [] as string[]);', 'reduce>copy:s',
        'return xs.reduce((s, x) => s.concat(x), names[0]);'],
    ['a constant computed key', 'let acc = {}; for (const x of xs) { acc = { ...acc, [x.id]: x }; }', 'for-of>copy:acc',
        'let acc = {}; for (const x of xs) { acc = { ...acc, [LAST]: x }; }'],
    ['a sort kept in a cache', 'for (const x of xs) { if (!seen.has(x)) { seen.add(x); use([...ys].sort()); } }', 'for-of>sort:ys',
        'for (const x of xs) { if (!cache.has(x.k)) { cache.set(x.k, [...ys].sort()); } }'],
    ['a length limit that is not the number of turns', 'while (queue.length > 0 && out.length < 500) { const n = queue.shift(); queue.push(...n.kids); }', 'while>drain:queue',
        'for (let i = 0; i < 500 && queue.length > 0; i++) { const n = queue.shift(); queue.push(...n.kids); }'],
    ['a copy that stops at its own length', 'let acc = []; while (out.length < 5) { acc = [...acc, next()]; }', 'while>copy:acc',
        'let acc = []; while (acc.length < 5) { acc = [...acc, next()]; }'],
    ['a reduceRight', 'return xs.reduceRight((acc, x) => [...acc, x.id], []);', 'reduceRight>copy:acc',
        'return xs.reduceRight((acc, x) => ({ ...acc, total: acc.total + x }), { total: 0 });'],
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

    it.each(PAIRS)('regression: %s', async (_name, reported, key, clean) => {
        expect(await introduced(EMPTY, { 'src/a.ts': inFunction(reported) })).toEqual([`info ${key}`]);
        expect(await introduced(EMPTY, { 'src/a.ts': inFunction(clean) })).toEqual([]);
    });

    it('regression: H4: another function using the same name does not make an unchanged line new', async () => {
        const before = "export function f(xs) {\n  const kinds = ['a', 'b'];\n  for (const x of xs) { use(x, [...kinds].sort()); }\n}\n";
        for (const other of ['g() {\n  const kinds = load();\n  return kinds;', 'g(kinds) {\n  kinds.push(1);', 'g(kinds) {\n  kinds = [];']) {
            expect(await introduced({ 'src/a.ts': before }, { 'src/a.ts': `${before}export function ${other}\n}\n` })).toEqual([]);
        }
        const grown = before.replace('  for', '  kinds.push(...xs);\n  for');
        expect(await introduced({ 'src/a.ts': before }, { 'src/a.ts': grown })).toEqual(['info for-of>sort:kinds']);
    });

    it('regression: Low: editing only the comparator does not make a sort new, and changing the collection does', async () => {
        const before = inFunction('for (const x of xs) { ys.sort(); use(x); }');
        expect(await introduced({ 'src/a.ts': before }, { 'src/a.ts': before.replace('sort()', 'sort((a, b) => a - b)') })).toEqual([]);
        expect(await introduced({ 'src/a.ts': before }, { 'src/a.ts': before.replace('ys.sort', 'ys.rows.sort') })).toEqual(['info for-of>sort:ys']);
    });

    it.each(['dist/a.js', 'packages/x/dist/a.js', 'src/a.generated.ts', 'src/a.min.js', 'src/a.bundle.js'])('regression: Low: generated file %s is not reported', async (path) => {
        expect(await introduced({ [path]: 'export {};\n' }, { [path]: inFunction('for (const x of xs) { ys.sort(); use(x); }') })).toEqual([]);
    });

    it.each([
        ['a field', 'private rows = [];', 'this.rows = this.rows.concat(x);'],
        ['a typed field', 'rows: Row[];', 'this.rows = this.rows.concat(x);'],
        ['a private field', '#rows = [];', 'this.#rows = [...this.#rows, x];'],
    ])('regression: a copy into %s of a class is reported, and one into a string field is not', async (_name, field, body) => {
        const file = (declared: string): string => `export class A {\n  ${declared}\n  f(xs) {\n    for (const x of xs) { ${body} }\n  }\n}\n`;
        expect(await introduced(EMPTY, { 'src/a.ts': file(field) })).toEqual(['info for-of>copy:this']);
        expect(await introduced(EMPTY, { 'src/a.ts': file("rows = '';").replace(/\[\.\.\.(this\.#rows), x\]/, '$1.concat(x)') })).toEqual([]);
    });

    it('regression: the work per line does not grow with the file, whatever its shape', () => {
        const shapes: Array<(n: number) => string> = [
            (n) => `for (const x of xs) {\n${')].sort();\n'.repeat(n)}`,
            (n) => `${'for (const x of xs) {\n'.repeat(n / 10)}${'ys.sort();\n'.repeat(n)}${'}\n'.repeat(n / 10)}`,
            (n) => `for (const x of xs) {\n${'{ const q = [...ys].sort(); q.push(x); }\n'.repeat(n)}}\n`,
        ];
        for (const shape of shapes) {
            const [small, large] = [200, 2000].map((n) => workDone(() => superlinearInLoop.derive(input(shape(n)))));
            expect(large!).toBeLessThan(small! * 20);
        }
    });

    it('regression: a test file is not reported, and neither is what was there before the run', async () => {
        const body = inFunction('for (const x of xs) { ys.sort(); use(x); }');
        expect(await introduced({ 'src/a.test.ts': 'export {};\n' }, { 'src/a.test.ts': body })).toEqual([]);
        expect(await introduced({ 'src/a.ts': body }, { 'src/a.ts': `// moved\n${body}` })).toEqual([]);
    });
});
