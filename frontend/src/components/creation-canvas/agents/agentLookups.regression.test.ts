// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { evidenceReader } from '@/lib/sessionAgents/runSteps';
import { useBoardObjectNames } from './useBoardObjectNames';

const SIZES = [30, 100, 300];

/** Rows that count how often their id is read. */
function countedRows<T extends object>(count: number, more: (index: number) => T, idOf: (index: number) => string | number) {
  const reads = { count: 0 };
  const rows = Array.from({ length: count }, (_, index) => Object.defineProperty(more(index), 'id', { get: () => { reads.count += 1; return idOf(index); } }));
  return { reads, rows };
}

it('reads a check\'s evidence in the order it happened, each step once, leaving out what is not there', () => {
  const steps = [{ id: 7 }, { id: 9 }, { id: 12 }];
  expect(evidenceReader(steps)([12, 7, 12, 99])).toEqual([{ id: 7 }, { id: 12 }]);
});

it('regression: the steps of a run are read once for all its checks', () => {
  for (const size of SIZES) {
    const { reads, rows } = countedRows(size, () => ({ id: 0 }), (index) => index);
    const evidence = evidenceReader(rows);
    for (let check = 0; check < size; check += 1) expect(evidence([check])).toHaveLength(1);
    expect(reads.count).toBe(size);
  }
});

it('regression: a board\'s names are read once however many an agent is given, and in either spelling', () => {
  for (const size of SIZES) {
    const { reads, rows } = countedRows(size, (index) => ({ id: '', name: `Object ${index}` }), (index) => `ID-${index}`);
    const { result } = renderHook(() => useBoardObjectNames(rows));
    for (let index = 0; index < size; index += 1) expect(result.current(`id-${index}`)).toBe(`Object ${index}`);
    expect(result.current('gone')).toBeNull();
    expect(reads.count).toBe(size);
  }
});
