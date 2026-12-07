import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// All 14 hand-rolled panels were migrated; none is excluded.
const PANELS = [
  'AuditLogPanel',
  'BillingPanel',
  'EmailDeliveriesPanel',
  'ErrorsPanel',
  'HealthPanel',
  'ImpersonationSessionsPanel',
  'NewsletterPanel',
  'PersonasPanel',
  'PrivacyPanel',
  'ReleaseNotesPanel',
  'SecurityPanel',
  'TenantsPanel',
  'UsagePanel',
  'UsersPanel',
];

const read = (name: string) => readFileSync(join(__dirname, `${name}.tsx`), 'utf8');

describe('regression: admin panels load through useAdminData', () => {
  for (const name of PANELS) {
    it(`${name} imports useAdminData`, () => {
      // A directory panel loads through `useAdminDirectory`: `useAdminData` plus search + paging.
      expect(read(name)).toMatch(/import\s*\{[^}]*\b(useAdminData|useAdminDirectory)\b[^}]*\}\s*from/);
    });
    it(`${name} has no hand-rolled loading flag`, () => {
      expect(read(name)).not.toMatch(/\[\s*loading\s*,\s*setLoading\s*\]\s*=\s*useState\(\s*true\s*\)/);
      expect(read(name)).not.toContain('useState(true)');
    });
  }
});
