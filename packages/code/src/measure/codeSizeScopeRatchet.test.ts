import { describe, expect, it } from 'vitest';
import { compareScopes, lowerScopes } from './codeSizeScopeRatchet.js';
import type { CodeSizeScope } from './codeSizeScopes.js';

const scope = (name: string, productionLines: number, godFiles: number, testLines = 5): CodeSizeScope => ({ name, include: ['x/**'], productionLines, testLines, godFiles });

describe('compareScopes', () => {
  it('names each held number that rose, with its old and new value, and ignores test lines', () => {
    const rises = compareScopes(
      [scope('billing', 100, 2), scope('gateway', 200, 3)],
      [{ name: 'billing', productionLines: 101, testLines: 999, godFiles: 2 }, { name: 'gateway', productionLines: 150, testLines: 0, godFiles: 4 }],
    );
    expect(rises).toEqual([
      { name: 'billing', metric: 'productionLines', baseline: 100, measured: 101 },
      { name: 'gateway', metric: 'godFiles', baseline: 3, measured: 4 },
    ]);
  });

  it('is clean when every number is equal or lower, and skips a scope with no measurement', () => {
    expect(compareScopes([scope('a', 10, 1), scope('b', 10, 1)], [{ name: 'a', productionLines: 10, testLines: 0, godFiles: 0 }])).toEqual([]);
  });
});

describe('lowerScopes', () => {
  it('takes every held number that fell and follows the test lines', () => {
    const { scopes, refused } = lowerScopes([scope('a', 100, 5, 7)], [{ name: 'a', productionLines: 90, testLines: 12, godFiles: 4 }]);
    expect(refused).toEqual([]);
    expect(scopes).toEqual([{ name: 'a', include: ['x/**'], productionLines: 90, testLines: 12, godFiles: 4 }]);
  });

  it('regression: --update never raises a held number: a scope that rose keeps its stored lines and is refused', () => {
    const { scopes, refused } = lowerScopes([scope('a', 100, 5), scope('b', 50, 1)], [
      { name: 'a', productionLines: 120, testLines: 1, godFiles: 3 },
      { name: 'b', productionLines: 40, testLines: 1, godFiles: 1 },
    ]);
    expect(refused).toEqual([{ name: 'a', metric: 'productionLines', baseline: 100, measured: 120 }]);
    expect(scopes.find((s) => s.name === 'a')).toMatchObject({ productionLines: 100, godFiles: 3 });
    expect(scopes.find((s) => s.name === 'b')).toMatchObject({ productionLines: 40 });
  });

  it('regression: --rebaseline stores the measurement up or down and refuses nothing', () => {
    const { scopes, refused } = lowerScopes([scope('a', 100, 5), scope('b', 50, 1)], [
      { name: 'a', productionLines: 120, testLines: 1, godFiles: 6 },
      { name: 'b', productionLines: 40, testLines: 2, godFiles: 0 },
    ], { rebaseline: true });
    expect(refused).toEqual([]);
    expect(scopes.find((s) => s.name === 'a')).toMatchObject({ productionLines: 120, testLines: 1, godFiles: 6 });
    expect(scopes.find((s) => s.name === 'b')).toMatchObject({ productionLines: 40, testLines: 2, godFiles: 0 });
  });

  it('leaves a scope with no measurement as stored', () => {
    const stored = scope('a', 10, 1);
    expect(lowerScopes([stored], []).scopes).toEqual([stored]);
  });
});
