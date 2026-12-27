/** Keep the analyzer adapter compatible with the engine contract. */

import { describe, expect, it } from 'vitest';
import type { AnalyzerRunFinding, AnalyzerRunResult, ImportedRuleFinding } from '../delta/adapters/analyzer.js';
import type { AnalyzerFinding, AnalyzerResult, RuleFinding } from './contract.js';

/** Compiles only when `F` is assignable to `T`. */
const assignable = <T>() => <F extends T>(value?: F): F | undefined => value;

describe('agent-tools analyzer shapes are run-delta shapes', () => {
    it('ImportedRuleFinding → RuleFinding, AnalyzerRunFinding → AnalyzerFinding, AnalyzerRunResult → AnalyzerResult', () => {
        assignable<RuleFinding>()<ImportedRuleFinding>();
        assignable<AnalyzerFinding>()<AnalyzerRunFinding>();
        assignable<AnalyzerResult>()<AnalyzerRunResult>();
        expect(true).toBe(true);
    });
});
