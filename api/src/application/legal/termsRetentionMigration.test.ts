import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';

const sql = readFileSync(resolve(__dirname, '../../../migrations/1391_terms_data_retention_and_storage_limits.sql'), 'utf8');

describe('terms 2.2.0 migration', () => {
  it('adds the retention and storage section with tokens, never typed figures', () => {
    expect(sql).toContain('## 10A. Data retention and storage limits');
    for (const tier of ['free', 'pro', 'teams']) {
      expect(sql).toContain(`{{plan.${tier}.dataStorageBytesPerSeat}}`);
      expect(sql).toContain(`{{plan.${tier}.historyRetentionDays}}`);
    }
    const section = sql.slice(sql.indexOf('## 10A.'), sql.indexOf('$section$;'));
    for (const plan of Object.values(PLAN_LIMITS)) {
      expect(section).not.toContain(String(plan.historyRetentionDays));
    }
  });

  it('states writes blocked at the cap, reads/export/delete open, and nothing deleted before retention passes', () => {
    expect(sql).toMatch(/blocked until space is freed/);
    expect(sql).toMatch(/read your data, export it from each surface that offers export, and delete it/);
    expect(sql).toMatch(/Nothing is deleted before then/);
  });

  it('carries a last-updated date, publishes as the active version (re-acceptance) and keeps history', () => {
    expect(sql).toContain('**Last updated:**');
    expect(sql).toContain("'**Version:** 2.2.0'");
    expect(sql).toMatch(/UPDATE legal_documents SET is_active = false/);
    expect(sql).toMatch(/INSERT INTO legal_document_versions/);
  });
});
