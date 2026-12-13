import { describe, expect, it } from 'vitest';
import { diffOps, diffOpsOrReplace, MAX_CELLS, toLines } from './lineDiff';

const ops = (a: string[], b: string[]) => diffOps(a, b)!.map((o) => `${o.op[0]}${o.oldIndex ?? '-'}${o.newIndex ?? '-'}`);

describe('diffOps', () => {
    it('is all equal for identical versions, in order', () => {
        expect(ops(['a', 'b'], ['a', 'b'])).toEqual(['e00', 'e11']);
    });

    it('matches the common head and tail without a table and diffs only the middle', () => {
        expect(ops(['a', 'x', 'c'], ['a', 'y', 'c'])).toEqual(['e00', 'r1-', 'a-1', 'e22']);
    });

    it('puts removals before additions within one change and numbers each side in its own text', () => {
        expect(ops(['a', 'b'], ['b', 'c'])).toEqual(['r0-', 'e10', 'a-1']);
    });

    it('answers an empty side as all additions or all removals', () => {
        expect(ops([], ['a', 'b'])).toEqual(['a-0', 'a-1']);
        expect(ops(['a'], [])).toEqual(['r0-']);
        expect(ops([], [])).toEqual([]);
    });

    it('gives up (null) past the cell cap, and diffOpsOrReplace then replaces everything', () => {
        const side = Math.ceil(Math.sqrt(MAX_CELLS)) + 1;
        const a = Array.from({ length: side }, (_, i) => `a${i}`);
        const b = Array.from({ length: side }, (_, i) => `b${i}`);
        expect(diffOps(a, b)).toBeNull();
        const replaced = diffOpsOrReplace(a.slice(0, 2), b.slice(0, 2));
        expect(replaced.map((o) => o.op)).toEqual(['remove', 'remove', 'add', 'add']);
        const huge = diffOpsOrReplace(a, b);
        expect(huge).toHaveLength(a.length + b.length);
    });
});

describe('toLines', () => {
    it('drops the empty element a final newline leaves, reads CRLF and CR as LF, and reads an empty text as no lines', () => {
        expect(toLines('a\nb\n')).toEqual(['a', 'b']);
        expect(toLines('a\r\nb\rc')).toEqual(['a', 'b', 'c']);
        expect(toLines('')).toEqual([]);
        expect(toLines('\n')).toEqual(['']);
    });
});
