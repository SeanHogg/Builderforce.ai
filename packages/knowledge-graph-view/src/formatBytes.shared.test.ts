import { describe, expect, it } from 'vitest';
import { formatBytes } from '@builderforce/format-bytes';

describe('formatBytes (the view formatter is the shared one)', () => {
    it('regression: a negative or non-finite size reads as 0 B, never "-5 B" or "NaN KB"', () => {
        expect(formatBytes(-5)).toBe('0 B');
        expect(formatBytes(Number.NaN)).toBe('0 B');
    });

    it('regression: a size past a terabyte reads in TB instead of thousands of GB', () => {
        expect(formatBytes(2 * 1024 ** 4)).toBe('2.0 TB');
    });
});
