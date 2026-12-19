import { describe, expect, it } from 'vitest';
import type { DimensionResult, MeasuredBy, RunDelta } from './contract.js';
import { unmeasuredRules } from './ruleCoverage.js';

const dimension = (id: DimensionResult['id'], measuredBy: MeasuredBy[], reasons: string[] = []): DimensionResult => ({
    id, verdict: 'same', reasons, findings: [], metrics: [], measuredBy,
});

const deltaOf = (...dimensions: DimensionResult[]): RunDelta => ({ dimensions } as unknown as RunDelta);

const ok = (tool: string): MeasuredBy => ({ tool, version: '1', status: 'ok' });

describe('unmeasuredRules', () => {
    it('regression: a static rule that ran ok and is not gated is measured', () => {
        expect(unmeasuredRules(deltaOf(dimension('ilities.reliability', [ok('catch-swallowed')])), ['catch-swallowed'])).toEqual([]);
    });

    it('regression: a static rule that was skipped, threw or never ran is not measured', () => {
        const skipped = dimension('ilities.flexibility', [{ tool: 'layer-boundary', version: '1', status: 'skipped', reason: 'no-layers' }]);
        const threw = dimension('ilities.reliability', [{ tool: 'catch-swallowed', version: '1', status: 'failed', reason: 'rule-threw' }]);
        expect(unmeasuredRules(deltaOf(skipped, threw), ['layer-boundary', 'catch-swallowed', 'kind-switch'])).toEqual(['layer-boundary', 'catch-swallowed', 'kind-switch']);
    });

    it('regression: a static rule its comparability reason gates (its own producer missing on a side) is not measured', () => {
        const gated = dimension('ilities.reliability', [ok('catch-swallowed')], ['not-comparable', 'tool-missing:catch-swallowed']);
        expect(unmeasuredRules(deltaOf(gated), ['catch-swallowed'])).toEqual(['catch-swallowed']);
    });

    it('regression: an analyzer-only kind is measured only when its analyzer ran ok on every side', () => {
        const absent = dimension('ilities.maintainability', [{ tool: 'duplicates', version: '', status: 'skipped', reason: 'no-analyzer-host' }]);
        const measured = dimension('ilities.maintainability', [ok('duplicates')]);
        const beforeFailed = dimension('ilities.maintainability', [ok('duplicates'), { tool: 'duplicates', version: '', status: 'failed', side: 'before' }]);
        expect(unmeasuredRules(deltaOf(absent), ['duplicate-implementation'])).toEqual(['duplicate-implementation']);
        expect(unmeasuredRules(deltaOf(measured), ['duplicate-implementation'])).toEqual([]);
        expect(unmeasuredRules(deltaOf(beforeFailed), ['duplicate-implementation'])).toEqual(['duplicate-implementation']);
        expect(unmeasuredRules(deltaOf(dimension('ilities.maintainability', [])), ['duplicate-implementation'])).toEqual(['duplicate-implementation']);
    });

    it('regression: a facts-tier kind (clone-group, unused-export) is vouched only by its analyzer, never by its static row alone', () => {
        const staticOnly = dimension('ilities.maintainability', [ok('clone-group'), ok('unused-export')]);
        expect(unmeasuredRules(deltaOf(staticOnly), ['clone-group', 'unused-export'])).toEqual(['clone-group', 'unused-export']);
        const analyzed = dimension('ilities.maintainability', [ok('jscpd'), ok('knip')]);
        expect(unmeasuredRules(deltaOf(analyzed), ['clone-group', 'unused-export'])).toEqual([]);
    });

    it('regression: stale analyzer data is not a measurement', () => {
        const stale = dimension('security', [ok('osv-scanner')], ['not-comparable', 'analyzer-data-stale:osv-scanner']);
        expect(unmeasuredRules(deltaOf(stale), ['vulnerable-dependency'])).toEqual(['vulnerable-dependency']);
    });

    it('regression: a head-switched delta measured nothing', () => {
        const switched = dimension('ilities.reliability', [ok('catch-swallowed')], ['head-switched']);
        expect(unmeasuredRules(deltaOf(switched), ['catch-swallowed'])).toEqual(['catch-swallowed']);
    });
});
