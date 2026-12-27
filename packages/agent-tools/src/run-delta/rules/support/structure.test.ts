import { describe, expect, it } from 'vitest';
import type { RuleInput } from '../../contract.js';
import { filePairs } from './files.js';

/** The `structure` of one after-side file: its brackets are all code. */
function structureOf(text: string): string {
    const input = { changed: [{ path: 'a.tsx' }], before: new Map(), after: new Map([['a.tsx', { path: 'a.tsx', text }]]) };
    return filePairs(input as unknown as RuleInput)[0]!.after!.structure;
}
const brackets = (text: string): string => structureOf(text).replace(/[^()[\]{}]/g, '');

describe('TextView.structure', () => {
    it('regression: blanks what is inside a regex literal and keeps the layout', () => {
        expect(structureOf('if (/\\(/g.test(s)) f();')).toBe('if (/  /g.test(s)) f();');
    });

    it('regression: a JSX closing tag before a regex on the same line leaves every bracket paired', () => {
        expect(brackets("ms.map((m) => <li><b>{ms.indexOf(m)}</b><i>{m.t.replace(/^\\d+(/, '')}</i></li>)")).toBe('((){()}{()})');
    });

    it('regression: a spaced slash in JSX text blanks no expression', () => {
        expect(brackets('<b>{m.n}, / {m.total} / 3</b>')).toBe('{}{}');
    });
});
