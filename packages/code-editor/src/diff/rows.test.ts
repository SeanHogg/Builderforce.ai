import { describe, expect, it } from 'vitest';
import { diffLines, diffStat, sideBySide } from './index';

describe('diffLines', () => {
    it('numbers equal rows in both texts, removed rows in the old text and added rows in the new', () => {
        const rows = diffLines('a\nb\nc', 'a\nB\nc');
        expect(rows.map((r) => [r.op, r.text, r.oldLine, r.newLine])).toEqual([
            ['equal', 'a', 1, 1], ['remove', 'b', 2, null], ['add', 'B', null, 2], ['equal', 'c', 3, 3],
        ]);
    });

    it('reads a created text as all additions and a deleted one as all removals', () => {
        expect(diffLines('', 'x\ny').map((r) => r.op)).toEqual(['add', 'add']);
        expect(diffLines('x\ny', '').map((r) => r.op)).toEqual(['remove', 'remove']);
    });

    it('regression: two texts too large to compare still show a change (all removed, then all added), never nothing', () => {
        const side = 2100;
        const a = Array.from({ length: side }, (_, i) => `a${i}`).join('\n');
        const b = Array.from({ length: side }, (_, i) => `b${i}`).join('\n');
        const rows = diffLines(a, b);
        expect(rows).toHaveLength(side * 2);
        expect(rows[0]!.op).toBe('remove');
        expect(rows[side]!.op).toBe('add');
    });
});

describe('diffStat and sideBySide', () => {
    it('counts the three kinds', () => {
        expect(diffStat(diffLines('a\nb', 'a\nc\nd'))).toEqual({ added: 2, removed: 1, unchanged: 1 });
    });

    it('zips a run of removals against the following additions so an edit sits on one row', () => {
        const pairs = sideBySide(diffLines('a\nb\nc', 'a\nB\nC\nD'));
        expect(pairs.map((p) => [p.left?.text ?? null, p.right?.text ?? null, p.changed])).toEqual([
            ['a', 'a', false], ['b', 'B', true], ['c', 'C', true], [null, 'D', true],
        ]);
    });
});
