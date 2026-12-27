import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DeltaRule } from '../contract.js';
import { DEFAULT_REGISTRIES } from '../registry/defaults.js';
import { facts } from '../testing/fixturePorts.js';
import { startWorkCounter, type WorkCounter } from '../testing/workCount.js';
import { a11yViolation } from './ilities/a11yViolation.js';
import { floatingPromise } from './ilities/floatingPromise.js';
import { unboundedQuery } from './performance/unboundedQuery.js';
import { catchSwallowed } from './ilities/catchSwallowed.js';
import { routeSchemaChanged } from './ilities/routeSchemaChanged.js';
import { nestedIteration } from './performance/nestedIteration.js';
import { renderHot } from './performance/renderHot.js';
import { superlinearInLoop } from './performance/superlinearInLoop.js';
import { kindSwitch } from './quality/kindSwitch.js';
import { taintPath } from './taintPath.js';

/**
 * The rules of `scaling.test.ts` on COUNTED work ({@link startWorkCounter}), which a loaded runner cannot change.
 * Linear work grows 4× with 4× the input (a little over: longer numbers, binary searches), a quadratic 16×. Its own
 * file, so its own process: the counter must start before a rule first runs.
 */

const SMALL = 500, LARGE = 2000, LIMIT = 4.5;

let counter: WorkCounter;
beforeAll(async () => { counter = await startWorkCounter(); });
afterAll(() => counter.stop());

type Unit = (k: number, after: boolean, size: number) => string;

/** One block of a file every rule here has something to read in: a component, two loops and a guarded route. */
const everyRule: Unit = (k, after) => [
    `export const Panel${k} = ({ rows, ids }) => {`,
    `  const kept = rows.filter((r) => ids.some((i) => i === r.id${after ? ' + 1' : ''}));`,
    `  for (const r of rows) { const known = new Set(ids${after ? '.keys()' : ''}); show(known.has(r.id)); }`,
    `  return <form>{kept.map((r) => <Item onPick={() => pick(r)}>{r.id}</Item>)}<input${after ? '' : ` id="f${k}"`} /></form>;`,
    '};',
    `const Schema${k} = z.object({ id: z.${after && k % 2 ? 'number' : 'string'}() });`,
    `app.use('/v1/p${k}/*', requireAuth);`,
    `app.put('/v1/p${k}/rows', zValidator('json', Schema${k}), save);`,
    '',
].join('\n');

/** How many times more work 4× the input takes. */
async function growth(work: (n: number) => () => void): Promise<number> {
    const small = await counter.count(work(SMALL));
    return await counter.count(work(LARGE)) / small;
}

const derive = (rule: DeltaRule, unit: Unit) => (n: number): (() => void) => {
    const path = 'src/panels.tsx';
    const side = (after: boolean) => new Map([[path, { path, text: Array.from({ length: n }, (_, k) => unit(k, after, n)).join('') }]]);
    const before = side(false), after = side(true);
    return () => {
        const out = rule.derive({
            changed: [{ path, beforeHash: 'b', afterHash: 'a', attribution: 'run-modified-existing', status: 'modified' }],
            before, after, beforeFacts: facts(), afterFacts: facts(), registries: DEFAULT_REGISTRIES, runKind: 'standard', churn: new Map(),
        });
        if (out.before.length + out.after.length === 0) throw new Error(`${rule.id} found nothing: the input no longer reaches its work`);
    };
};

describe('rule work grows with the input, counted', () => {
    it.each([nestedIteration, superlinearInLoop, renderHot, routeSchemaChanged, a11yViolation].map((r) => [r.id, r] as const))(
        '%s: 4× input under 4.5× work', async (_id, rule) => {
            expect(await growth(derive(rule, everyRule))).toBeLessThan(LIMIT);
        }, 120_000);

    it.each([
        ['unclosed fetch', floatingPromise, () => 'fetch(a;\n'],
        ['unclosed select', unboundedQuery, () => 'db.select().from(t).where(a;\n'],
        ['unclosed SQL tail', unboundedQuery, () => "db.raw('SELECT * FROM t').where(a(b;\n"],
        ['nested handlers', floatingPromise, (k: number, _after: boolean, n: number) =>
            (k === 0 ? 'p.then(x);' : '') + 'p.then(' + (k === n - 1 ? 'v' + ',fail)'.repeat(n) + ';' : '')],
    ] as const)('regression: %s statements share the scan', async (_name, rule, unit) => {
        const ratio = await growth(derive(rule, unit));
        expect(ratio).toBeLessThan(LIMIT);
    }, 120_000);

    it('regression: a route reads the middleware covering its path, not every `.use` before it', async () => {
        const guarded: Unit = (k, after) =>
            `app.use('/v1/g${k}/*', requireAuth);\napp.get('/v1/g${k}/one', validator('query', z.${after ? 'any' : 'string'}()), show);\n`;
        expect(await growth(derive(routeSchemaChanged, guarded))).toBeLessThan(LIMIT);
    }, 120_000);

    it.each([catchSwallowed, kindSwitch, renderHot, routeSchemaChanged, taintPath].map((r) => [r.id, r] as const))(
        'regression: %s: brackets nothing closes are not each searched for to the end of the file', async (_id, rule) => {
            // The first block gives every rule something to find; no later one closes its calls or its `catch`.
            const unclosed: Unit = (k, after) => (k === 0
                ? `${everyRule(1, after, 1)}switch (n.kind) { case 'a': case 'b': case 'c': }\ntry { go(); } catch {}\nexec(req.body.cmd);\n`
                : `app.use('/v1/u${k}/*', requireAuth;\napp.get('/v1/u${k}', show;\nuseEffect(() => go;\nswitch (n.kind;\nexec(req.body.cmd;\ntry { go(); } catch {\n`);
            expect(await growth(derive(rule, unclosed))).toBeLessThan(LIMIT);
        }, 120_000);

    it.each([
        ['a scan of every earlier item', (xs: string[]) => { for (const [i] of xs.entries()) xs.filter((_, j) => j < i); }],
        ['a built-in search per item', (xs: string[]) => { for (const x of xs) xs.includes(x); }],
        ['a line number counted from the start per item', (xs: string[]) => { const text = xs.join('\n'); for (const x of xs) text.slice(0, text.indexOf(x)); }],
        ['a pattern run over the whole text per item', (xs: string[]) => { const text = xs.join('\n'); for (const _ of xs) /!$/.test(text); }],
    ])('the counter sees %s', async (_name, quadratic) => {
        expect(await growth((n) => { const xs = Array.from({ length: n }, (_, k) => `item${k}`); return () => quadratic(xs); })).toBeGreaterThan(12);
    }, 120_000);
});
