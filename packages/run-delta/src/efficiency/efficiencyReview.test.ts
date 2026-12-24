import { describe, expect, it } from 'vitest';
import { percentile } from '@builderforce/code/measure';
import type { CpuProfileSummary, RunTrace, TraceSpan } from './contract.js';
import { DEFAULT_TELEMETRY_WRITES_PER_RUN } from './contract.js';
import { normalizeProfileUrl, summarizeCpuProfile } from './cpuProfile.js';
import { analyzeRunEfficiency } from './registry.js';
import { MODULE_UNBUDGETED } from './rules/hotspot.js';
import { orchestrationP50Ms } from './rules/orchestrationShare.js';

const HOTSPOT = 'efficiency.hotspot';
const SINK = 'efficiency.sink-write-amplification';

const summary = (modules: [string, number][]): CpuProfileSummary => ({
    totalSamples: 1000,
    selfByModule: modules.map(([module, samples]) => ({ module, samples, share: samples / 1000 })),
    selfByFunction: [],
});

describe('regression: efficiency.hotspot sums a prefix and never over-claims measured', () => {
    it('10.5% split across three files under a 5% prefix budget is a hotspot, though each file is under 5%', () => {
        const profile = summary([
            ['packages/agent-run/src/telemetry/a.ts', 35],
            ['packages/agent-run/src/telemetry/b.ts', 35],
            ['packages/agent-run/src/telemetry/c.ts', 35],
            ['packages/other/x.ts', 895],
        ]);
        const report = analyzeRunEfficiency({ profile, budgets: { hotspotSelfShare: { 'packages/agent-run/src/telemetry/': 0.05, 'packages/other/': 1 } } });
        const found = report.findings.filter((f) => f.ruleId === HOTSPOT);
        expect(found.map((f) => [f.location, f.params])).toEqual([
            ['packages/agent-run/src/telemetry/a.ts', { share: 0.105, budget: 0.05, prefix: 'packages/agent-run/src/telemetry/', modules: 3 }],
        ]);
        expect(report.measured).toContain(HOTSPOT);
    });

    it('the self share of modules under no budgeted prefix is one unmeasured entry with the unjudged share', () => {
        const profile = summary([
            ['packages/agent-run/src/a.ts', 100],
            ['node_modules/sdk/index.js', 600],
            ['(garbage collector)', 300],
        ]);
        const report = analyzeRunEfficiency({ profile, budgets: { hotspotSelfShare: { 'packages/agent-run/': 0.5 } } });
        expect(report.unmeasured.filter((u) => u.ruleId === HOTSPOT)).toEqual([
            { ruleId: HOTSPOT, reason: MODULE_UNBUDGETED, location: MODULE_UNBUDGETED, params: { share: 0.9, modules: 2 } },
        ]);
        expect(report.measured).not.toContain(HOTSPOT);
    });
});

describe('regression: summarizeCpuProfile normalizes frames relative to repoRoot', () => {
    const root = 'C:\\code\\agentic\\Builderforce.ai';
    it('repo source outside packages/ becomes repo-relative; dependencies keep the node_modules form', () => {
        expect(normalizeProfileUrl('file:///C:/code/agentic/Builderforce.ai/api/src/index.ts', root)).toBe('api/src/index.ts');
        expect(normalizeProfileUrl('C:\\code\\agentic\\Builderforce.ai\\clients\\vscode\\src\\extension.ts', root)).toBe('clients/vscode/src/extension.ts');
        expect(normalizeProfileUrl('file:///c:/code/agentic/Builderforce.ai/frontend/src/app.tsx', root)).toBe('frontend/src/app.tsx');
        expect(normalizeProfileUrl('file:///C:/code/agentic/Builderforce.ai/packages/a/src/foo.ts', root)).toBe('packages/a/src/foo.ts');
        expect(normalizeProfileUrl('file:///C:/code/agentic/Builderforce.ai/node_modules/.pnpm/b@1/node_modules/b/i.js', root)).toBe('node_modules/b/i.js');
        expect(normalizeProfileUrl('file:///home/u/repo/api/src/x.ts', '/home/u/repo/')).toBe('api/src/x.ts');
        // Outside the root, and with no root: the packages/ fallback, as before.
        expect(normalizeProfileUrl('file:///D:/elsewhere/packages/z/z.ts', root)).toBe('packages/z/z.ts');
        expect(normalizeProfileUrl('file:///C:/code/agentic/Builderforce.ai/api/src/index.ts')).toBe('C:/code/agentic/Builderforce.ai/api/src/index.ts');
    });

    it('summarizeCpuProfile charges a repo frame to its repo-relative module', () => {
        const s = summarizeCpuProfile({
            nodes: [{ id: 1, callFrame: { functionName: 'handle', url: 'file:///C:/code/agentic/Builderforce.ai/api/src/route.ts', lineNumber: 4 } }],
            samples: [1, 1],
        }, { repoRoot: root });
        expect(s.selfByModule).toEqual([{ module: 'api/src/route.ts', samples: 2, share: 1 }]);
    });
});

describe('efficiency.sink-write-amplification counts telemetry writes only', () => {
    it('regression: the budget is one telemetry write per RUN; checkpoint saves are not telemetry writes', () => {
        expect(DEFAULT_TELEMETRY_WRITES_PER_RUN).toBe(1);
        // A 12-tick run saved 12 checkpoints (`settle.store_save`) and delivered its spans once, in the outcome payload.
        const spans: TraceSpan[] = Array.from({ length: 12 }, (_, step) => ({ stage: 'settle', op: 'store_save', ms: 2, step }));
        const trace: RunTrace = { spans, steps: 12, telemetryWrites: 1 };
        const report = analyzeRunEfficiency({ trace });
        expect(report.findings.filter((f) => f.ruleId === SINK)).toEqual([]);
        expect(report.measured).toContain(SINK);
    });
});

describe('regression: orchestrationP50Ms uses the shared nearest-rank percentile', () => {
    it('an even run count takes the lower middle (nearest rank), not the mean of the two middles', () => {
        const run = (ms: number) => ({ spans: [{ stage: 'kernel', ms }] });
        expect(orchestrationP50Ms([run(100), run(400), run(200), run(300)])).toBe(percentile([100, 200, 300, 400], 50));
        expect(orchestrationP50Ms([run(100), run(400), run(200), run(300)])).toBe(200);
    });
});
