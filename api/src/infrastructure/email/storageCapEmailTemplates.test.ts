import { describe, expect, it } from 'vitest';
import { EMAIL_MESSAGES } from './emailMessages';
import { STORAGE_CAP_EMAIL_TEMPLATES } from './storageCapEmailTemplates';

const TO = 'owner@example.com';
const MiB = 1024 * 1024;
const compose = STORAGE_CAP_EMAIL_TEMPLATES.storageCapNotice;
// regression: one byte format everywhere (2026-12-16) — allowances are binary sizes.
const input = (threshold: 80 | 100) => ({ threshold, usedBytes: 45 * MiB, capBytes: 50 * MiB, appBaseUrl: 'https://app.example' });

describe('storage figures', () => {
  // regression: one byte format everywhere (2026-12-16) — the notice uses the shared byte formatter, not its own decimal one.
  it('regression: states the used and allowed sizes with the one shared rule', () => {
    const mail = compose(EMAIL_MESSAGES.en, { threshold: 100, usedBytes: 1024 * MiB, capBytes: 50 * MiB, appBaseUrl: 'https://app.example' }, TO);
    expect(mail.body).toContain('1.0 GB');
    expect(mail.body).toContain('50.0 MB');
  });
});

describe('storageCapNotice', () => {
  for (const [locale, copy] of Object.entries(EMAIL_MESSAGES)) {
    it(`renders the 80% and 100% notices in ${locale} with the figures and the billing link`, () => {
      const warn = compose(copy, input(80), TO);
      const full = compose(copy, input(100), TO);
      expect(warn.subject).not.toBe(full.subject);
      for (const mail of [warn, full]) {
        expect(mail.subject).not.toMatch(/\{\w+\}/);
        expect(mail.body).not.toMatch(/\{\w+\}/);
        // regression: one byte format everywhere (2026-12-16)
        expect(mail.body).toContain('45.0 MB');
        expect(mail.body).toContain('https://app.example/settings/billing');
      }
    });
  }

  it('only the 100% notice states the write impact', () => {
    const copy = EMAIL_MESSAGES.en;
    expect(compose(copy, input(100), TO).body).toContain(copy.storageCap.impact100);
    expect(compose(copy, input(80), TO).body).not.toContain(copy.storageCap.impact100);
  });
});
