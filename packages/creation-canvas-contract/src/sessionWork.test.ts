import { describe, expect, it } from 'vitest';
import { SESSION_MERGED, confirmsSessionName, isSessionRefusal, leftOutOfMerge, mergeShift, readMergedInto } from './sessionWork.js';

it('regression: a merge leaves out who is only in a session that goes, each of them once', () => {
  const [ann, bob, cam] = ['Ann', 'Bob', null].map((name, at) => ({ id: `p${at}`, name }));
  expect(leftOutOfMerge([ann!], [[ann!, bob!], [bob!, cam!]])).toEqual([bob, cam]);
  expect(leftOutOfMerge([ann!, bob!], [[bob!]])).toEqual([]);
});

it('regression: only the answer for a merged session names another one', () => {
  expect(readMergedInto({ code: SESSION_MERGED, details: { mergedInto: 'b' } })).toBe('b');
  expect([{ code: 'other', details: { mergedInto: 'b' } }, { code: SESSION_MERGED }, { code: SESSION_MERGED, details: { mergedInto: 7 } }].map(readMergedInto)).toEqual([null, null, null]);
});

describe('deleting a session by its name', () => {
  it('capitals and spaces around the name do not count, the name does', () => {
    expect(confirmsSessionName('  order DISCOUNTS ', 'Order discounts')).toBe(true);
    expect(confirmsSessionName('Order', 'Order discounts')).toBe(false);
    expect(confirmsSessionName('', 'Order discounts')).toBe(false);
  });

  it('regression: a session without a name is not confirmed by typing nothing', () => {
    expect(confirmsSessionName('', '')).toBe(false);
    expect(confirmsSessionName(' ', '  ')).toBe(false);
  });
});

it('tells a refusal from any other code', () => {
  expect(isSessionRefusal('session_running')).toBe(true);
  expect([undefined, null, 'failed', 409].some(isSessionRefusal)).toBe(false);
});

describe('two boards on one', () => {
  const at = (x: number, y: number, corner: { minX: number; minY: number } | null = null) => ({ area: { x, y }, corner });

  it('regression: each object stands on the ground where its session stood', () => {
    const first = at(10, 20, { minX: 100, minY: 50 }), second = at(24, 15, { minX: -40, minY: 0 }), perPx = 0.02;
    const shift = mergeShift(first, second, perPx);
    // The first object of the second session, measured from the first session's corner.
    expect((-40 + shift.x - 100) * perPx).toBeCloseTo(14, 1);
    expect((0 + shift.y - 50) * perPx).toBeCloseTo(-5, 1);
  });

  it('a board without objects begins at its own (0, 0)', () => {
    expect(mergeShift(at(0, 0), at(2, 0), 0.02)).toEqual({ x: 100, y: 0 });
  });
});
