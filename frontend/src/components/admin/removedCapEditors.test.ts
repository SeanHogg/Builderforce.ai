import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const here = (relative: string) => new URL(relative, import.meta.url);
const read = (relative: string) => readFileSync(here(relative), 'utf8');

describe('removed tenant cap editors (zero-cost platform §7.3)', () => {
  it('regression: the paid-overflow, premium-cap and image-credit editors are gone', () => {
    for (const file of ['TenantPaidOverflowCapEditor', 'TenantPremiumCapEditor', 'TenantImageCreditsEditor']) {
      expect(existsSync(here(`./${file}.tsx`)), file).toBe(false);
    }
  });

  it('regression: the tenants panel no longer mounts them', () => {
    const panel = read('./panels/TenantsPanel.tsx');
    for (const name of ['TenantPaidOverflowCapEditor', 'TenantPremiumCapEditor', 'TenantImageCreditsEditor']) {
      expect(panel, name).not.toContain(name);
    }
  });

  it('regression: adminApi carries none of their setters or tenant fields', () => {
    const api = read('../../lib/adminApi.ts');
    for (const name of [
      'setTenantPaidOverflowCap', 'setTenantPremiumCap', 'setTenantImageCreditsLimit',
      'paidOverflowDailyCap', 'premiumDailyCap', 'imageCreditsDailyLimit',
    ]) {
      expect(api, name).not.toContain(name);
    }
  });
});
