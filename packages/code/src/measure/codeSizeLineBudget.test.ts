import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkLineBudgets, droppedLineBudgetCount, parseCodeSizeLineBudgets } from './codeSizeLineBudget.js';
import type { ScopeMeasurement } from './codeSizeScopeRatchet.js';

const m = (name: string, productionLines: number): ScopeMeasurement => ({ name, productionLines, testLines: 0, godFiles: 0 });
const budget = { name: 'b', scopes: ['a', 'c'], maxProductionLines: 100 };

describe('parseCodeSizeLineBudgets', () => {
  it('keeps a well-formed budget', () => {
    expect(parseCodeSizeLineBudgets([{ ...budget, decided: 'x' }])).toEqual([budget]);
  });

  it('drops malformed and duplicate-named entries, and non-arrays give none', () => {
    const bad = [
      null,
      { ...budget, name: '' },
      { ...budget, scopes: [] },
      { ...budget, scopes: ['a', 3] },
      { ...budget, name: 'dup-scopes', scopes: ['a', 'a'] },
      { ...budget, maxProductionLines: -1 },
      { ...budget, maxProductionLines: 'x' },
      budget,
      { ...budget, maxProductionLines: 5 },
    ];
    expect(parseCodeSizeLineBudgets(bad)).toEqual([budget]);
    expect(parseCodeSizeLineBudgets(undefined)).toEqual([]);
    expect(parseCodeSizeLineBudgets({})).toEqual([]);
  });
});

describe('droppedLineBudgetCount', () => {
  it('regression: a malformed budget is counted so the guard can fail closed instead of passing without it', () => {
    expect(droppedLineBudgetCount(undefined)).toBe(0);
    expect(droppedLineBudgetCount([budget])).toBe(0);
    expect(droppedLineBudgetCount([budget, { name: 'x' }, { ...budget, scopes: ['a', 'a'] }])).toBe(2);
    expect(droppedLineBudgetCount({})).toBe(1);
  });
});

describe('checkLineBudgets', () => {
  it('regression: a missing scope fails even when the sum is under the ceiling', () => {
    expect(checkLineBudgets([budget], [m('a', 1)])).toEqual([{ name: 'b', max: 100, measured: 1, missingScopes: ['c'] }]);
  });

  it('regression: one budget can be both over its ceiling and missing a scope', () => {
    expect(checkLineBudgets([budget], [m('a', 150)])).toEqual([{ name: 'b', max: 100, measured: 150, missingScopes: ['c'] }]);
  });

  it('regression: a zero ceiling holds only at zero lines', () => {
    const zero = { name: 'z', scopes: ['a'], maxProductionLines: 0 };
    expect(checkLineBudgets([zero], [m('a', 0)])).toEqual([]);
    expect(checkLineBudgets([zero], [m('a', 1)])).toEqual([{ name: 'z', max: 0, measured: 1, missingScopes: [] }]);
  });

  it('is clean under the ceiling and exactly at it', () => {
    expect(checkLineBudgets([budget], [m('a', 40), m('c', 59)])).toEqual([]);
    expect(checkLineBudgets([budget], [m('a', 40), m('c', 60)])).toEqual([]);
  });

  it('breaches over the ceiling with the measured sum', () => {
    expect(checkLineBudgets([budget], [m('a', 40), m('c', 61), m('other', 9999)])).toEqual([
      { name: 'b', max: 100, measured: 101, missingScopes: [] },
    ]);
  });

  it('breaches when a named scope was not measured, naming it', () => {
    expect(checkLineBudgets([budget], [m('a', 10)])).toEqual([{ name: 'b', max: 100, measured: 10, missingScopes: ['c'] }]);
  });
});

describe('the baseline file', () => {
  it('regression: the zero-cost line budget is 100,000 across the five touched scopes', () => {
    const raw = JSON.parse(readFileSync(new URL('../../../../scripts/code-size.baseline.json', import.meta.url), 'utf8')) as { lineBudgets?: unknown };
    const budgets = parseCodeSizeLineBudgets(raw.lineBudgets);
    expect(budgets.find((b) => b.name === 'zeroCostPlatform')).toEqual({
      name: 'zeroCostPlatform',
      scopes: ['billing', 'scheduled', 'gateway', 'durableObjects', 'pricingUi'],
      maxProductionLines: 100000,
    });
  });
});
