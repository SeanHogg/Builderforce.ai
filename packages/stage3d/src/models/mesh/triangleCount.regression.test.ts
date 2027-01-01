import { afterEach, expect, it, vi } from 'vitest';
import { countAsciiStl, countObj } from '../__fixtures__/atOnce';

afterEach(() => { vi.restoreAllMocks(); });

it('counts what a line starts with: blanks before it, both line ends, never the word further in', () => {
    expect(countAsciiStl('solid a\n endfacet\r\n\tendfacet\nx endfacet\nendfacet endfacet')).toBe(3);
    expect(countObj('v 0 0 0\nf 1 2 3\r\n  f 1 2 3 4\nof 1 2 3\nf ')).toBe(3);
    expect(countAsciiStl('')).toBe(0);
});

it('regression: a file with every word on one line is counted in one walk', () => {
    const copiedFor = (words: number) => {
        const source = 'x ' + 'endfacet '.repeat(words);
        const slice = vi.spyOn(String.prototype, 'slice');
        const count = countAsciiStl(source);
        const copied = slice.mock.results.reduce((sum, { value }) => sum + (value as string).length, 0);
        slice.mockRestore();
        return { count, copied, length: source.length };
    };
    for (const words of [100, 300, 1_000]) {
        const { count, copied, length } = copiedFor(words);
        expect(count).toBe(0);
        expect(copied).toBeLessThanOrEqual(length);
    }
});
