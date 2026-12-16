import { expect, it } from 'vitest';
import { extractFromSymbolsYielding, type SymbolFile } from './seedCode.js';

/** DEFER-G024: the seed extract's yield is injectable, so its tests count it instead of timing an interval on a loaded runner. */
const files: SymbolFile[] = Array.from({ length: 400 }, (_, i) => ({
    path: `src/m${i % 10}/f${i}.ts`,
    symbols: [{ name: `fn${i}`, kind: 'function', exported: true, line: 1 } as never],
}));

it('regression: the signal is read after each injected yield, so aborting inside it abandons the extract', async () => {
    const ctl = new AbortController();
    expect(await extractFromSymbolsYielding('r', files, undefined, ctl.signal, async () => { ctl.abort(); })).toBeNull();
});
