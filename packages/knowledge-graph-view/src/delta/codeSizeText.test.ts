import { describe, expect, it } from 'vitest';
import { codeSizePercent, codeSizeText } from './codeSizeText';
import { DEFAULT_RUN_DELTA_LABELS, runDeltaLabels } from './labels';

const L = DEFAULT_RUN_DELTA_LABELS;
const grouped = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

describe('codeSizeText', () => {
    it('writes a shrink as "Code: 12,340 → 12,100 lines (−240, −1.9%)" with a true minus', () => {
        expect(codeSizeText(L, { beforeLines: 12_340, afterLines: 12_100 }, grouped)).toBe('Code: 12,340 → 12,100 lines (−240, −1.9%)');
    });

    it('writes a rise with a plus sign', () => {
        expect(codeSizeText(L, { beforeLines: 1_000, afterLines: 1_250 }, grouped)).toBe('Code: 1,000 → 1,250 lines (+250, +25%)');
    });

    it('writes no change as 0 and 0%', () => {
        expect(codeSizeText(L, { beforeLines: 500, afterLines: 500 }, grouped)).toBe('Code: 500 → 500 lines (0, 0%)');
    });

    it('has no percentage to give when there was no code before', () => {
        expect(codeSizePercent(0, 40)).toBe(0);
        expect(codeSizePercent(1_000, 981)).toBe(-1.9);
    });

    it('takes every word from the catalog, so another language reorders them', () => {
        const german = runDeltaLabels((key) => ({ codeSize: 'Code: {before} → {after} Zeilen ({change}; {percent})' } as Record<string, string>)[key]);
        expect(codeSizeText(german, { beforeLines: 10, afterLines: 8 }, grouped)).toBe('Code: 10 → 8 Zeilen (−2; −20%)');
    });

    it('falls back to the runtime formatter when the host passes none', () => {
        expect(codeSizeText(L, { beforeLines: 4, afterLines: 3 })).toContain('Code: 4 → 3 lines');
    });
});
