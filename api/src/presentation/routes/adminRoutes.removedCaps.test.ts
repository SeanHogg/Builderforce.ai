import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';


const read = (relative: string): string => readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), relative), 'utf8');

/** Every adminRoutes*.ts source in this folder (composer, sub-routers, schemas), tests excluded. */
const adminRouteSources = (): string[] =>
  readdirSync(dirname(fileURLToPath(import.meta.url)))
    .filter((f) => /^adminRoutes.*\.ts$/.test(f) && !f.endsWith('.test.ts'))
    .map((f) => read(`./${f}`));

/**
 * The paid-overflow, premium and image-credit caps are retired (zero-cost platform §7.3) and their
 * columns were dropped by migration 1400: nothing may expose or seed them.
 */
describe('removed tenant caps (admin + demo seed)', () => {
  it('regression: the admin routes expose no endpoint for the retired caps and no longer list their columns', () => {
    const routes = adminRouteSources().join('\n');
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
