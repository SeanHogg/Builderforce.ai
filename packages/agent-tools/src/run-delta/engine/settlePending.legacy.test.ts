/** Rows persisted by older builds lack arrays the engine reads: the engine itself treats them as empty. */

import { describe, expect, it } from 'vitest';
import type { RunDelta } from '../contract.js';
import { ANALYZER_RULES } from '../registry/analyzers.js';
import { hasPendingAnalyzers, settlePendingAnalyzers } from './settlePending.js';

const asDelta = (raw: unknown): RunDelta => raw as RunDelta;

describe('settlePending on a legacy stored delta', () => {
    it('regression: a delta without `dimensions` has nothing pending and is returned as it is', () => {
        const legacy = asDelta({ digest: 'x' });
        expect(hasPendingAnalyzers(legacy)).toBe(false);
        expect(settlePendingAnalyzers(legacy, 'interrupted', ANALYZER_RULES)).toBe(legacy);
    });

    it('regression: a dimension without `measuredBy`, or a null dimension, no longer throws `reading some`', () => {
        const legacy = asDelta({ dimensions: [{ id: 'quality' }, null], blocking: [], digest: 'x' });
        expect(hasPendingAnalyzers(legacy)).toBe(false);
        expect(settlePendingAnalyzers(legacy, 'interrupted', ANALYZER_RULES)).toBe(legacy);
    });

    it('regression: a legacy dimension beside a pending one settles the pending one; missing `reasons` / `blocking` are empty', () => {
        const mixed = asDelta({ dimensions: [{ id: 'quality' }, { id: 'security', measuredBy: [{ tool: 'gitleaks', version: '', status: 'pending' }] }], digest: 'x' });
        expect(hasPendingAnalyzers(mixed)).toBe(true);
        const settled = settlePendingAnalyzers(mixed, 'interrupted', ANALYZER_RULES);
        expect(hasPendingAnalyzers(settled)).toBe(false);
        expect(settled.blocking).toEqual([]);
        const security = settled.dimensions.find((d) => d.id === 'security')!;
        expect(security.measuredBy).toContainEqual({ tool: 'gitleaks', version: '', status: 'failed', reason: 'interrupted', side: 'after' });
        expect(security.reasons).toEqual([]);
        expect(settled.dimensions.find((d) => d.id === 'quality')).toMatchObject({ measuredBy: [], reasons: [] });
    });
});
