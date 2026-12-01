import { describe, expect, it } from 'vitest';
import { readResourceBudget } from './resourceBudget';

const budget = { cpuMillis: 500, memoryMiB: 256, wallSeconds: 60, storageMiB: 0 };

describe('readResourceBudget', () => {
  it('returns nothing when no budget is declared', () => {
    expect(readResourceBudget({ version: 1 })).toEqual({});
  });

  it('accepts a complete integer budget within bounds', () => {
    expect(readResourceBudget({ resourceBudget: budget })).toEqual({ budget });
  });

  it.each([null, [], 'big', 5])('rejects a non-object budget (%j)', (resourceBudget) => {
    expect(readResourceBudget({ resourceBudget })).toEqual({ issue: 'resourceBudget' });
  });

  it.each([
    ['cpuMillis', 0],
    ['memoryMiB', 1.5],
    ['wallSeconds', '60'],
    ['storageMiB', -1],
    ['cpuMillis', 2147483648],
    ['memoryMiB', Number.NaN],
  ])('names the field that is missing, fractional, mistyped or out of range (%s = %j)', (key, value) => {
    expect(readResourceBudget({ resourceBudget: { ...budget, [key]: value } })).toEqual({ issue: `resourceBudget.${key}` });
  });

  it('requires every field', () => {
    const { wallSeconds: _omitted, ...partial } = budget;
    expect(readResourceBudget({ resourceBudget: partial })).toEqual({ issue: 'resourceBudget.wallSeconds' });
  });

  it('rejects an undeclared field', () => {
    expect(readResourceBudget({ resourceBudget: { ...budget, gpus: 1 } })).toEqual({ issue: 'resourceBudget.gpus' });
  });
});
