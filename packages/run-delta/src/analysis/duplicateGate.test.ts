/**
 * The duplicate-implementation gate end to end: the analyzer's identities through memory lineage, the session projection, the fix
 * prompt and the code health stop, over in-memory trees. New tests only; nothing here changes an older test.
 */

import { parseSync as parse } from 'oxc-parser';
import { describe, expect, it } from 'vitest';
import type { DeltaFinding, DeltaPorts, RunDelta } from '../contract.js';
import { computeRunDelta } from '../engine/computeRunDelta.js';
import { duplicationCounts, failingSurvivors } from '../engine/duplication.js';
import { isFresh } from '../engine/findingFacts.js';
import { measuredDirs } from './duplicateScope.js';
import { MAX_SUMMARY_SURVIVORS, summarizeRunDelta } from '../summary.js';
import { actionableFindings, fixTurnPrompt } from '../fixPrompt.js';
import { createCodeHealthStop } from '../codeHealthStop.js';
import { consolidationIntent } from '../intent/consolidationIntent.js';
import { ANALYZER_RULES, ANALYZER_TOOLS } from '../registry/analyzers.js';
import { defaultDimensionRegistry } from '../registry/dimensions.js';
import { sessionReport } from '../session.js';
import { staticSessionDelta } from '../staticSession.js';
import { fixture } from '../testing/fixturePorts.js';
import { deltaWith, dupFinding, reportWith } from '../testing/duplicationFixtures.js';
import { duplicatesAnalyze, type SideTree } from './duplicatesAnalyzer.js';

const body = (name: string, bump = 1): string => `export function ${name}(rows: number[], factor: number): number {
    let total = 0;
    for (const row of rows) {
        if (row > factor) {
            total += row * factor;
        } else if (row < 0) {
            total -= row;
        } else {
            total += ${bump};
        }
    }
    const average = rows.length > 0 ? total / rows.length : 0;
    return Math.round(average * 100) / 100 + factor * rows.length - total;
}
`;

type Files = Record<string, string>;

const treeOf = (before: Files, after: Files): SideTree => {
    const pick = (side: 'before' | 'after') => (side === 'before' ? before : after);
    return { list: async (side) => Object.keys(pick(side)).sort(), read: async (side, path) => pick(side)[path] ?? null };
};

const sidesOf = (before: Files, after: Files) => ({
    before: async (path: string) => before[path] ?? null,
    after: async (path: string) => after[path] ?? null,
});

/** Only the duplicates analyzer row: the built-in diff rules (untested-change, api-breaking) are not what this gate is about. */
const DUPLICATES_ONLY = {
    ...defaultDimensionRegistry(), rules: [], metrics: [],
    analyzers: ANALYZER_RULES.filter((r) => r.tool === ANALYZER_TOOLS.duplicates),
};

/** The full engine over two trees with the duplicates analyzer bound, then the session projection scoped to `paths`. */
async function sessionOf(before: Files, after: Files, paths: string[]) {
    const { input, ports } = fixture(before, after);
    const withPort: DeltaPorts = { ...ports, analyze: duplicatesAnalyze(treeOf(before, after), { dirs: [''], parse }) };
    const delta = await computeRunDelta(input, DUPLICATES_ONLY, withPort);
    return { delta, report: sessionReport(delta, { paths }) };
}

const duplicateFindingsOf = (delta: RunDelta): DeltaFinding[] => delta.dimensions.flatMap((d) => d.findings).filter((f) => f.ruleId === 'duplicate-implementation');

describe('duplicate lineage through the real engine', () => {
    it('regression: a third copy added to a group is actionable (the group grew)', async () => {
        const two: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f') };
        const { delta, report } = await sessionOf(two, { ...two, 'src/c.ts': body('f') }, ['src/c.ts']);
        expect(duplicateFindingsOf(delta).map((f) => f.lineage)).toEqual(['changed']);
        expect(actionableFindings(report).map((f) => f.ruleId)).toEqual(['duplicate-implementation']);
        expect(fixTurnPrompt(report, 1, 2)).toContain('duplicate-implementation');
    });

    it('regression: a copy deleted from a group of three (shrank) is not actionable on an ordinary run', async () => {
        const three: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f'), 'src/c.ts': body('f') };
        const { delta, report } = await sessionOf(three, { 'src/a.ts': three['src/a.ts']!, 'src/b.ts': three['src/b.ts']! }, ['src/c.ts']);
        expect(duplicateFindingsOf(delta).map((f) => f.lineage)).toEqual(['changed']);
        expect(actionableFindings(report)).toEqual([]);
        expect(fixTurnPrompt(report, 1, 2)).toBeNull();
    });

    it('regression: editing one copy of an old duplicate in place is not actionable on an ordinary run', async () => {
        const before: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f') };
        const { report } = await sessionOf(before, { ...before, 'src/b.ts': body('f', 2) }, ['src/b.ts']);
        expect(actionableFindings(report).filter((f) => f.ruleId === 'duplicate-implementation')).toEqual([]);
        expect(fixTurnPrompt(report, 1, 2)).toBeNull();
    });

    it('regression: an edit that turns an exact group into a near group (the anchor changes) is not fresh and not actionable', async () => {
        const before: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f') };
        const edited = body('f').replace('row < 0', 'row <= 0');
        const { delta, report } = await sessionOf(before, { ...before, 'src/b.ts': edited }, ['src/b.ts']);
        const dups = duplicateFindingsOf(delta);
        expect(dups.map((f) => [f.params.match, f.lineage])).toEqual([['near', 'changed']]);
        expect(dups.some(isFresh)).toBe(false);
        expect(report.findings.filter((f) => f.ruleId === 'duplicate-implementation')).toEqual([]);
        expect(actionableFindings(report)).toEqual([]);
    });

    it('regression: a consolidation that removes one copy of three leaves maintainability NOT worse and the finding out of the session report', async () => {
        const three: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f'), 'src/c.ts': body('f') };
        const { delta, report } = await sessionOf(three, { 'src/a.ts': three['src/a.ts']!, 'src/b.ts': three['src/b.ts']! }, ['src/c.ts']);
        const dims = delta.dimensions.filter((d) => d.findings.some((f) => f.ruleId === 'duplicate-implementation'));
        expect(dims.map((d) => d.id)).toEqual(['ilities.maintainability']);
        expect(dims[0]!.verdict).not.toBe('worse');
        expect(delta.headline).not.toBe('worse');
        expect(delta.blocking).toEqual([]);
        expect(report.findings.filter((f) => f.ruleId === 'duplicate-implementation')).toEqual([]);
    });

    it('regression: a third copy added in a file that already holds a copy is fresh', async () => {
        const before: Files = { 'src/a.ts': body('f'), 'src/b.ts': body('f') };
        const second = `${body('f')}\n${body('g')}`;
        const { delta, report } = await sessionOf(before, { ...before, 'src/a.ts': second }, ['src/a.ts']);
        const dups = duplicateFindingsOf(delta);
        expect(dups.map((f) => f.lineage)).toEqual(['changed']);
        expect(dups.every(isFresh)).toBe(true);
        expect(actionableFindings(report).map((f) => f.ruleId)).toEqual(['duplicate-implementation']);
    });
});

describe('fixTurnPrompt on a changed duplicate group', () => {
    const changed = (change: 'grew' | 'shrank' | undefined, beforeCopies: number, afterCopies: number): DeltaFinding => {
        const copy = (side: 'before' | 'after', n: number) => ({ side, path: `src/m${n}.ts`, line: 1, note: 'f' });
        const f = dupFinding({ lineage: 'changed', members: [['src/m0.ts', 1], ['src/m1.ts', 1]] });
        return {
            ...f, ...(change ? { change } : {}),
            evidence: [
                ...Array.from({ length: beforeCopies }, (_, n) => copy('before', n)),
                ...Array.from({ length: afterCopies }, (_, n) => copy('after', n)),
            ],
        };
    };

    it('regression: grow is actionable, shrink and edit-in-place are not', () => {
        const prompt = (f: DeltaFinding) => fixTurnPrompt(reportWith([f], ['src/m0.ts']), 1, 2);
        expect(prompt(changed('grew', 2, 3))).toContain('duplicate-implementation');
        expect(prompt(changed(undefined, 2, 3))).toContain('duplicate-implementation');
        expect(prompt(changed('shrank', 3, 2))).toBeNull();
        expect(prompt(changed(undefined, 2, 2))).toBeNull();
    });
});

describe('the gate end to end', () => {
    const BEFORE: Files = { 'src/old.ts': body('computeScore'), 'src/shared.ts': 'export const k = 1;\n' };
    const AFTER: Files = { 'src/old.ts': body('computeScore'), 'src/shared.ts': body('computeScore') };

    it('regression: an old copy persisting beside a new shared helper is listed by a consolidation stop', async () => {
        const analyze = duplicatesAnalyze(treeOf(BEFORE, AFTER), { dirs: [''], parse });
        const measured: string[][] = [];
        const stop = createCodeHealthStop({
            maxRounds: () => 2, root: () => '/r', onError: () => undefined,
            measure: async (paths, signal, _budget, intent) => {
                measured.push([...intent.named]);
                return staticSessionDelta(paths, sidesOf(BEFORE, AFTER), signal, { analyze, analyzerTools: [ANALYZER_TOOLS.duplicates], named: intent.named });
            },
        });
        const text = await stop({ codeChanged: true, touchedFiles: ['src/shared.ts'], task: 'consolidate the score helpers' });
        expect(text).toContain('src/old.ts:1');
        expect(text).toContain('src/shared.ts:1');
        expect(text).toContain('DELETE the others');
        expect(text).toContain('Duplicate implementations in measured packages: 0 → 1');
    });

    it('with an analyze port and analyzerTools only the named rows are enabled, so knip and jscpd never report not-measured', async () => {
        const report = await staticSessionDelta(['src/shared.ts'], sidesOf(BEFORE, AFTER), undefined, {
            analyze: duplicatesAnalyze(treeOf(BEFORE, AFTER), { dirs: [''], parse }), analyzerTools: [ANALYZER_TOOLS.duplicates],
        });
        const tools = report.analyzers.map((a) => a.tool);
        expect(tools).toContain('duplicates');
        expect(tools).not.toContain('knip');
        expect(tools).not.toContain('jscpd');
        expect(tools).not.toContain('gitleaks');
        expect(report.duplication?.measured).toBe(true);
    });

    it('regression: two SideTree implementations (different list order, same content) give identical DuplicationCounts', async () => {
        const hostA = treeOf(BEFORE, AFTER);
        const hostB: SideTree = {
            list: async (side, dirs) => [...(await hostA.list(side, dirs))].reverse(),
            read: async (side, path) => hostA.read(side, path),
        };
        const counts = async (tree: SideTree) =>
            (await staticSessionDelta(['src/shared.ts'], sidesOf(BEFORE, AFTER), undefined, {
                analyze: duplicatesAnalyze(tree, { dirs: [''], parse }), analyzerTools: [ANALYZER_TOOLS.duplicates],
            })).duplication;
        const [a, b] = [await counts(hostA), await counts(hostB)];
        expect(a?.measured).toBe(true);
        expect(b).toEqual(a);
    });
});

describe('named symbols on a consolidation run', () => {
    it('regression: a duplicate group the task names is a survivor and fails the run even outside the touched files', () => {
        const outside = dupFinding({ lineage: 'persisting', name: 'formatDate', members: [['lib/x.ts', 3], ['lib/y.ts', 9]] });
        const unrelated = dupFinding({ lineage: 'persisting', name: 'other', members: [['lib/p.ts', 1], ['lib/q.ts', 2]] });
        const delta = deltaWith([outside, unrelated]);
        const intent = consolidationIntent('consolidate `formatDate`');
        const counts = duplicationCounts(delta, ['src/a.ts'], intent.named);
        expect(counts.survivors.map((s) => s.name)).toEqual(['formatDate']);
        const report = sessionReport(delta, { paths: ['src/a.ts'], named: intent.named });
        const text = fixTurnPrompt(report, 1, 4, intent)!;
        expect(text).toContain('lib/x.ts:3, lib/y.ts:9');
        expect(text).not.toContain('lib/p.ts');
    });

    it('measures every group of the measured packages in the whole counts, labelled as such', () => {
        const a = dupFinding({ lineage: 'persisting', members: [['lib/x.ts', 3], ['lib/y.ts', 9]] });
        const report = sessionReport(deltaWith([a]), { paths: ['src/a.ts'] });
        expect(report.duplication?.after.groups).toBe(1);
        expect(report.duplication?.scopeAfter.groups).toBe(0);
    });
});

describe('failingSurvivors', () => {
    const counts = () => duplicationCounts(deltaWith([
        dupFinding({ lineage: 'persisting', name: 'old', members: [['src/a.ts', 1], ['src/b.ts', 2]] }),
        dupFinding({ lineage: 'introduced', name: 'fresh', members: [['src/c.ts', 1], ['src/d.ts', 2]] }),
        dupFinding({ lineage: 'changed', name: 'edited', members: [['src/e.ts', 1], ['src/f.ts', 2]] }),
    ]), ['src/a.ts', 'src/c.ts', 'src/e.ts']);

    it('regression: a consolidation fails on every survivor', () => {
        expect(failingSurvivors(counts(), true).map((s) => s.name)).toEqual(expect.arrayContaining(['old', 'fresh', 'edited']));
        expect(failingSurvivors(counts(), true)).toHaveLength(3);
    });

    it('regression: an ordinary run fails only on introduced or grown survivors, and returns an array', () => {
        const failing = failingSurvivors(counts(), false);
        expect(Array.isArray(failing)).toBe(true);
        expect(failing.map((s) => s.name)).toEqual(['fresh']);
    });
});

describe('summarizeRunDelta duplication', () => {
    const meta = { repoKey: 'r', surface: 'vscode', mode: 'interactive', computedAt: '2026-12-13T00:00:00Z' } as const;

    it('regression: the stored counts are scoped to the changed files and the survivor list is capped', () => {
        const many = Array.from({ length: MAX_SUMMARY_SURVIVORS + 5 }, (_, n) =>
            dupFinding({ lineage: 'persisting', name: `n${n}`, members: [[`src/p${n}.ts`, 1], [`src/q${n}.ts`, 2]] }));
        const outside = dupFinding({ lineage: 'persisting', name: 'outside', members: [['lib/x.ts', 1], ['lib/y.ts', 2]] });
        const base = deltaWith([...many, outside]);
        const delta = { ...base, impact: { ...base.impact, changedFiles: many.map((_, n) => `src/p${n}.ts`) } };
        const dup = summarizeRunDelta(delta, meta).duplication!;
        expect(dup.survivors).toHaveLength(MAX_SUMMARY_SURVIVORS);
        expect(dup.scopeAfter.groups).toBe(many.length);
        expect(dup.after.groups).toBe(many.length + 1);
    });
});

describe('measuredDirs', () => {
    const manifests = ['package.json', 'packages/a/package.json', 'packages/b/package.json'];

    it('regression: a consolidation also measures the package of every named symbol path, outermost only', () => {
        const intent = consolidationIntent('consolidate the helpers in `packages/b/src/x.ts`');
        const dirs = measuredDirs(['packages/a/src/one.ts'], manifests, intent);
        expect(dirs).toContain('packages/a');
        expect(dirs).toEqual([...dirs].sort());
    });

    it('is the changed-file scopes alone without an intent', () => {
        expect(measuredDirs(['packages/a/src/one.ts'], manifests)).toEqual(['packages/a']);
    });
});

describe('createCodeHealthStop rounds', () => {
    const base = { root: () => '/r', onError: () => undefined, stamp: async () => 'same' };

    it('regression: a consolidation raises a low default to its policy rounds, but never an explicit setting', async () => {
        const run = async (explicitRounds: boolean) => {
            let calls = 0;
            const stop = createCodeHealthStop({
                ...base, maxRounds: () => 1, explicitRounds,
                measure: async () => { calls += 1; return reportWith([], ['src/a.ts'], false); },
                stamp: async () => `s${calls}`,
            });
            for (let n = 0; n < 6; n += 1) await stop({ codeChanged: true, touchedFiles: ['src/a.ts'], task: 'consolidate the helpers' });
            return calls;
        };
        expect(await run(true)).toBe(1);
        expect(await run(false)).toBeGreaterThan(1);
    });
});

describe('createCodeHealthStop when duplication cannot be measured', () => {
    const unmeasured = () => reportWith([], ['src/a.ts'], false);
    const base = { maxRounds: () => 2, root: () => '/r', onError: () => undefined, stamp: async () => 'same' };
    const ask = (stop: ReturnType<typeof createCodeHealthStop>, task = 'consolidate the helpers') =>
        stop({ codeChanged: true, touchedFiles: ['src/a.ts'], task });

    it('regression: an unmeasured consolidation run is told ONCE that duplication could not be measured', async () => {
        const stop = createCodeHealthStop({ ...base, measure: async () => unmeasured() });
        const first = await ask(stop);
        expect(first).toContain('could not be measured');
        expect(first).toContain('must say that');
        expect(await ask(stop)).toBeNull();
    });

    it('regression: it never certifies the files clean while duplication is unmeasured (every stop measures again)', async () => {
        let calls = 0;
        const stop = createCodeHealthStop({ ...base, measure: async () => { calls += 1; return unmeasured(); } });
        await ask(stop);
        await ask(stop);
        await ask(stop);
        expect(calls).toBe(3);
    });

    it('regression: a measurement that throws says so once on a consolidation run, and never on an ordinary one', async () => {
        const errors: unknown[] = [];
        const stop = createCodeHealthStop({ ...base, onError: (e) => errors.push(e), measure: async () => { throw new Error('timed out'); } });
        expect(await ask(stop)).toContain('could not be measured');
        expect(await ask(stop)).toBeNull();
        expect(errors).toHaveLength(2);
        const ordinary = createCodeHealthStop({ ...base, measure: async () => { throw new Error('timed out'); } });
        expect(await ask(ordinary, 'fix the login bug')).toBeNull();
    });

    it('an ordinary run is never asked about duplication it did not measure', async () => {
        const stop = createCodeHealthStop({ ...base, measure: async () => unmeasured() });
        expect(await ask(stop, 'fix the login bug')).toBeNull();
    });
});
