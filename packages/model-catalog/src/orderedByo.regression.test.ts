import { expect, it } from 'vitest';
import { orderedByo } from './cloudOrder';

const item = (vendor: string | undefined, rank: number) => ({ vendor, rank });

it('keeps the vendors\' order and the gateway\'s ranking within each, and drops what no vendor holds', () => {
  const items = [item('b', 1), item('a', 2), item(undefined, 3), item('b', 4), item('c', 5)];
  expect(orderedByo(items, ['a', 'b', 'gone'], ({ vendor }) => vendor).map(({ rank }) => rank)).toEqual([2, 1, 4]);
});

it('regression: each candidate is asked for its vendor once, however many accounts are connected', () => {
  for (const count of [6, 20, 60]) {
    let asked = 0;
    const vendors = Array.from({ length: count }, (_, index) => `v${index}`);
    const ordered = orderedByo(vendors.map((vendor, rank) => item(vendor, rank)), vendors, ({ vendor }) => { asked += 1; return vendor; });
    expect(ordered).toHaveLength(count);
    expect(asked).toBe(count);
  }
});
