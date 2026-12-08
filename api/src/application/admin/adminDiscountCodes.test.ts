import { describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import {
  createDiscountCode,
  discountCodeError,
  discountCodeUpdates,
  discountDurationError,
  discountPercentError,
  listDiscountCodes,
  updateDiscountCode,
} from './adminDiscountCodes';

describe('discount field rules', () => {
  it('code: 3-64 of letters, digits, _ and -', () => {
    expect(discountCodeError('SAVE-20')).toBeNull();
    expect(discountCodeError('ab')).not.toBeNull();
  });
  it('percent is 1..100 and duration 1..20, integers only', () => {
    expect(discountPercentError(100)).toBeNull();
    expect(discountPercentError(0)).not.toBeNull();
    expect(discountDurationError(20)).toBeNull();
    expect(discountDurationError(2.5)).not.toBeNull();
  });
});

describe('listDiscountCodes', () => {
  it('returns the aggregated rows', async () => {
    // `db.execute` resolves a result object whose `rows` carry the SELECT output.
    const db = fakeDb([Object.assign([], { rows: [{ id: 'a', code: 'X', redemptionCount: 2 }] })]);
    expect(await listDiscountCodes(db as never)).toEqual([{ id: 'a', code: 'X', redemptionCount: 2 }]);
  });
});

describe('createDiscountCode', () => {
  const valid = { code: ' save20 ', percentOff: '20', durationYears: 1 };

  it('refuses a rule violation with 400 before touching the database', async () => {
    const db = fakeDb();
    expect(await createDiscountCode(db as never, { ...valid, percentOff: 500 }, 'u')).toEqual({
      error: 'percentOff must be an integer from 1 to 100', status: 400,
    });
    expect(db.calls).toHaveLength(0);
  });

  it('refuses a taken code with 409', async () => {
    const db = fakeDb([[{ id: 'x' }]]);
    expect(await createDiscountCode(db as never, valid, 'u')).toEqual({ error: 'Discount code already exists', status: 409 });
  });

  it('normalizes the code, defaults the plan and cycle, and records the creator', async () => {
    const db = fakeDb([[], [{ id: 'n', code: 'SAVE20' }]]);
    const out = await createDiscountCode(db as never, valid, 'u');
    expect(out).toEqual({ discountCode: { id: 'n', code: 'SAVE20' } });
    expect(db.calls[1]?.payload).toEqual({
      code: 'SAVE20', percentOff: 20, durationYears: 1, applicablePlan: 'pro', billingCycle: 'yearly',
      isActive: true, createdByUserId: 'u',
    });
  });

  it('honours teams / monthly / inactive', async () => {
    const db = fakeDb([[], [{ id: 'n' }]]);
    await createDiscountCode(db as never, { ...valid, applicablePlan: 'teams', billingCycle: 'monthly', isActive: false }, 'u');
    expect(db.calls[1]?.payload).toMatchObject({ applicablePlan: 'teams', billingCycle: 'monthly', isActive: false });
  });
});

describe('discountCodeUpdates', () => {
  it('normalizes the code and carries only the fields present', () => {
    const out = discountCodeUpdates({ code: ' abc ', isActive: false });
    expect(out).toMatchObject({ updates: { code: 'ABC', isActive: false } });
    expect('updates' in out && out.updates).not.toHaveProperty('percentOff');
  });

  it('returns the first broken rule', () => {
    expect(discountCodeUpdates({ code: 'a' })).toEqual({ error: 'Code must be 3–64 letters, numbers, _ or -' });
    expect(discountCodeUpdates({ percentOff: 0 })).toEqual({ error: 'percentOff must be an integer from 1 to 100' });
    expect(discountCodeUpdates({ durationYears: 99 })).toEqual({ error: 'durationYears must be an integer from 1 to 20' });
  });
});

describe('updateDiscountCode', () => {
  it('returns the row, or null when none matched', async () => {
    const db = fakeDb([[{ id: 'a' }], []]);
    expect(await updateDiscountCode(db as never, 'a', { isActive: false })).toEqual({ id: 'a' });
    expect(await updateDiscountCode(db as never, 'zz', { isActive: false })).toBeNull();
  });
});
