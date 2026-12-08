import { describe, expect, it } from 'vitest';
import { formatterFor } from '@/i18n/format';
import en from '@/i18n/messages/en.json';
import { commissionPriceBasis, type CommissionPriceKey } from './salesCommissionPrice';

const pricing = { currency: 'USD', pro: { monthly: 29, yearly: 290 }, teams: { perSeatMonthly: 19.5, perSeatYearly: 190, minimumSeats: 3 } };
const phrase = (key: CommissionPriceKey, amount: string) => en.admin.commissionsPanel.price[key].replace('{amount}', amount);

describe('commissionPriceBasis', () => {
  const money = formatterFor('en').money;

  it('prices pro and teams per cycle', () => {
    expect(commissionPriceBasis({ plan: 'pro', billingCycle: 'monthly' }, pricing, money, phrase)).toBe('$29/month');
    expect(commissionPriceBasis({ plan: 'pro', billingCycle: 'yearly' }, pricing, money, phrase)).toBe('$290/year');
    expect(commissionPriceBasis({ plan: 'teams', billingCycle: 'monthly' }, pricing, money, phrase)).toBe('$19.50/seat/month');
    expect(commissionPriceBasis({ plan: 'teams', billingCycle: 'yearly' }, pricing, money, phrase)).toBe('$190/seat/year');
  });

  it('shows a dash before pricing loads', () => {
    expect(commissionPriceBasis({ plan: 'pro', billingCycle: 'monthly' }, null, money, phrase)).toBe('—');
  });

  it('regression: monthly and yearly still pick the right amount and phrase via priceForCycle', () => {
    const seen: Array<[CommissionPriceKey, string]> = [];
    const spy = (key: CommissionPriceKey, amount: string) => { seen.push([key, amount]); return key; };
    const m = (value: number) => `#${value}`;
    commissionPriceBasis({ plan: 'pro', billingCycle: 'monthly' }, pricing, m, spy);
    commissionPriceBasis({ plan: 'pro', billingCycle: 'yearly' }, pricing, m, spy);
    commissionPriceBasis({ plan: 'teams', billingCycle: 'monthly' }, pricing, m, spy);
    commissionPriceBasis({ plan: 'teams', billingCycle: 'yearly' }, pricing, m, spy);
    expect(seen).toEqual([
      ['proMonthly', '#29'],
      ['proYearly', '#290'],
      ['seatMonthly', '#19.5'],
      ['seatYearly', '#190'],
    ]);
  });

  it('regression: the amount follows the locale and the pricing currency, not a hand-built "$"', () => {
    const de = formatterFor('de').money;
    const out = commissionPriceBasis({ plan: 'pro', billingCycle: 'monthly' }, { ...pricing, currency: 'EUR' }, de, phrase);
    expect(out).toContain('€');
    expect(out).not.toContain('$');
  });
});
