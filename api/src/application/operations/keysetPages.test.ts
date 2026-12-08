import { describe, expect, it } from 'vitest';
import { readAllKeysetPages } from './keysetPages';

/** A reader over `keys` that honours `key > after` and `limit`, recording each call. */
function reader(keys: number[]) {
  const calls: Array<{ after: number | undefined; limit: number }> = [];
  const readPage = async (after: number | undefined, limit: number) => {
    calls.push({ after, limit });
    return keys.filter((k) => after === undefined || k > after).sort((a, b) => a - b).slice(0, limit).map((id) => ({ id }));
  };
  return { readPage, calls };
}

describe('readAllKeysetPages', () => {
  it('reads a set that fits one page in exactly one statement', async () => {
    const { readPage, calls } = reader([1, 2, 3]);
    const rows = await readAllKeysetPages(readPage, (r) => r.id, 5);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3]);
    expect(calls).toHaveLength(1);
  });

  it('pages by the last key and returns every row once', async () => {
    const { readPage, calls } = reader([1, 2, 3, 4, 5, 6, 7]);
    const rows = await readAllKeysetPages(readPage, (r) => r.id, 3);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(calls.map((c) => c.after)).toEqual([undefined, 3, 6]);
    expect(calls.every((c) => c.limit === 3)).toBe(true);
  });

  it('asks once more after an exactly-full last page, and stops on the empty page', async () => {
    const { readPage, calls } = reader([1, 2, 3, 4]);
    const rows = await readAllKeysetPages(readPage, (r) => r.id, 2);
    expect(rows).toHaveLength(4);
    expect(calls).toHaveLength(3);
  });

  it('stops when a page does not advance the key (no spinning)', async () => {
    let n = 0;
    const rows = await readAllKeysetPages(async () => { n++; return [{ id: 5 }, { id: 5 }]; }, (r) => r.id, 2);
    expect(n).toBe(2);
    expect(rows).toHaveLength(4);
  });

  it('returns nothing for an empty set', async () => {
    expect(await readAllKeysetPages(reader([]).readPage, (r) => r.id, 2)).toEqual([]);
  });
});
