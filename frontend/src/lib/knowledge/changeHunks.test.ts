import { describe, expect, it } from 'vitest';
import { diffToHunks, tooLargeToDiff, MAX_DIFFABLE_LINES } from './changeHunks';

const lines = (n: number, edit?: Record<number, string>) =>
  Array.from({ length: n }, (_, i) => edit?.[i + 1] ?? `line ${i + 1}`).join('\n');

describe('diffToHunks', () => {
  it('windows one edit with three lines of context either side', () => {
    const { hunks, added, removed } = diffToHunks(lines(20), lines(20, { 10: 'changed' }));
    expect(added).toBe(1);
    expect(removed).toBe(1);
    expect(hunks).toHaveLength(1);
    const kinds = hunks[0]!.rows.map((r) => r.kind);
    expect(kinds.filter((k) => k === 'context')).toHaveLength(6);
    expect(hunks[0]!.rows.find((r) => r.kind === 'add')?.text).toBe('changed');
    expect(hunks[0]!.rows.find((r) => r.kind === 'del')?.text).toBe('line 10');
    expect(hunks[0]!.header).toBe('@@ -7,7 +7,7 @@');
  });

  it('splits distant edits into separate hunks', () => {
    const { hunks } = diffToHunks(lines(40), lines(40, { 3: 'a', 38: 'b' }));
    expect(hunks).toHaveLength(2);
  });

  it('treats a created file (no base) as all additions and a deleted one as all removals', () => {
    const created = diffToHunks(null, 'a\nb');
    expect(created).toMatchObject({ added: 2, removed: 0 });
    expect(created.hunks[0]!.rows.every((r) => r.kind === 'add')).toBe(true);
    const deleted = diffToHunks('a\nb', null);
    expect(deleted).toMatchObject({ added: 0, removed: 2 });
    expect(deleted.hunks[0]!.rows.every((r) => r.kind === 'del')).toBe(true);
  });

  it('yields no hunks for identical text', () => {
    expect(diffToHunks('a\nb', 'a\nb')).toEqual({ hunks: [], added: 0, removed: 0 });
  });
});

describe('tooLargeToDiff', () => {
  it('flags a pair of sides past the cap', () => {
    expect(tooLargeToDiff(lines(MAX_DIFFABLE_LINES), lines(10))).toBe(true);
    expect(tooLargeToDiff(lines(10), lines(10))).toBe(false);
    expect(tooLargeToDiff(null, null)).toBe(false);
  });
});
