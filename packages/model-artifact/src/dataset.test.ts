import { describe, expect, it } from 'vitest';
import { fnv1a32, parseCorpusJsonl, parseDatasetJsonl, splitOf, toCorpusJsonl, toDatasetJsonl, type DatasetRow } from './dataset';

const rows = (n: number, group?: (i: number) => string): DatasetRow[] =>
  Array.from({ length: n }, (_, i) => ({ instruction: `q${i}`, output: `a${i}`, ...(group ? { group: group(i) } : {}) }));

describe('fnv1a32', () => {
  it('matches the published FNV-1a test vectors', () => {
    expect(fnv1a32('')).toBe(0x811c9dc5);
    expect(fnv1a32('a')).toBe(0xe40c292c);
    expect(fnv1a32('foobar')).toBe(0xbf9cf968);
  });
});

describe('splitOf', () => {
  it('is deterministic for the same row and seed', () => {
    for (const row of rows(50)) expect(splitOf(row, 7, 0.2)).toBe(splitOf({ ...row }, 7, 0.2));
  });

  it('a different seed reshuffles', () => {
    const a = rows(200).map((row) => splitOf(row, 'a', 0.5));
    const b = rows(200).map((row) => splitOf(row, 'b', 0.5));
    expect(a).not.toEqual(b);
  });

  it('keeps the eval share within tolerance over 1000 rows', () => {
    const evalCount = rows(1000).filter((row) => splitOf(row, 42, 0.2) === 'eval').length;
    expect(evalCount).toBeGreaterThan(150);
    expect(evalCount).toBeLessThan(250);
  });

  it('never splits a group across train and eval', () => {
    const grouped = rows(1000, (i) => `doc-${i % 37}`);
    const sideOf = new Map<string, string>();
    for (const row of grouped) {
      const side = splitOf(row, 3, 0.3);
      const seen = sideOf.get(row.group!);
      if (seen) expect(side).toBe(seen);
      sideOf.set(row.group!, side);
    }
    expect(new Set(sideOf.values()).size).toBe(2);
  });

  it('a zero ratio is all train and a full ratio all eval', () => {
    expect(rows(20).every((row) => splitOf(row, 1, 0) === 'train')).toBe(true);
    expect(rows(20).every((row) => splitOf(row, 1, 1) === 'eval')).toBe(true);
  });

  it('splits corpus rows too', () => {
    expect(['train', 'eval']).toContain(splitOf({ text: 'hello' }, 1, 0.5));
  });
});

describe('dataset JSONL', () => {
  it('round-trips rows with fixed key order', () => {
    const input: DatasetRow[] = [
      { output: 'o', instruction: 'i', group: 'g', input: 'x' } as DatasetRow,
      { instruction: 'i2', output: 'o2' },
    ];
    const text = toDatasetJsonl(input);
    expect(text).toBe('{"instruction":"i","input":"x","output":"o","group":"g"}\n{"instruction":"i2","output":"o2"}\n');
    expect(parseDatasetJsonl(text)).toEqual({ rows: [input[0], input[1]], errors: [] });
  });

  it('reports bad lines by number and skips blank ones', () => {
    const parsed = parseDatasetJsonl('{"instruction":"a","output":"b"}\n\nnot json\n{"instruction":"a"}\n{"instruction":"a","output":"b","input":3}');
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.errors).toEqual([
      { line: 3, reason: 'not valid JSON' },
      { line: 4, reason: 'output is not a string' },
      { line: 5, reason: 'input is not a string' },
    ]);
  });

  it('refuses to serialise an invalid row', () => {
    expect(() => toDatasetJsonl([{ instruction: 'a' } as DatasetRow])).toThrow(/invalid dataset row/);
  });

  it('corpus rows round-trip', () => {
    const text = toCorpusJsonl([{ text: 't', group: 'g' }, { text: 'u' }]);
    expect(parseCorpusJsonl(text)).toEqual({ rows: [{ text: 't', group: 'g' }, { text: 'u' }], errors: [] });
  });
});
