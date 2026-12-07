import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relative: string): string => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), relative), 'utf8');

/**
 * The paid-overflow, premium and image-credit caps are retired (zero-cost platform §7.3): the admin
 * columns stay in the database (contract phase drops them) but nothing may expose or seed them.
 */
describe('removed tenant caps (admin + demo seed)', () => {
  it('regression: the admin routes expose no endpoint for the retired caps and no longer list their columns', () => {
    const routes = read('./adminRoutes.ts') + read('./adminRoutes.schemas.ts');
    for (const name of [
      'paid-overflow-cap', 'premium-cap', 'PaidOverflowCapBody', 'PremiumCapBody',
      'paid_overflow_daily_cap', 'premium_daily_cap', 'image_credits_daily_limit',
      'paidOverflowDailyCap', 'premiumDailyCap',
    ]) {
      expect(routes, name).not.toContain(name);
    }
  });

  it('regression: the demo seed no longer writes the retired paid-overflow cap', () => {
    expect(read('../../application/demo/demoSeedService.ts')).not.toContain('paidOverflowDailyCap');
  });
});
