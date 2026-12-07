import { describe, expect, it } from 'vitest';
import { EMAIL_MESSAGES } from './emailMessages';
import { formatStorageBytes, STORAGE_CAP_EMAIL_TEMPLATES } from './storageCapEmailTemplates';

const TO = 'owner@example.com';
const compose = STORAGE_CAP_EMAIL_TEMPLATES.storageCapNotice;
const input = (threshold: 80 | 100) => ({ threshold, usedBytes: 45_000_000, capBytes: 50_000_000, appBaseUrl: 'https://app.example' });

describe('formatStorageBytes', () => {
  it('states MB under a gigabyte and GB above it', () => {
    expect(formatStorageBytes(50_000_000)).toBe('50 MB');
    expect(formatStorageBytes(1_073_741_824)).toBe('1.1 GB');
    expect(formatStorageBytes(-5)).toBe('0 MB');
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
        expect(mail.body).toContain('45 MB');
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
