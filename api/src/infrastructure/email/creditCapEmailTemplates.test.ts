import { describe, expect, it } from 'vitest';
import { EMAIL_MESSAGES } from './emailMessages';
import { CREDIT_CAP_EMAIL_TEMPLATES } from './creditCapEmailTemplates';

const TO = 'owner@example.com';
const compose = CREDIT_CAP_EMAIL_TEMPLATES.creditCapNotice;
const input = (threshold: 80 | 100) => ({ threshold, remainingCredits: threshold === 100 ? 0 : 1_200, allowanceCredits: 6_000, appBaseUrl: 'https://app.example' });

describe('creditCapNotice', () => {
  for (const [locale, copy] of Object.entries(EMAIL_MESSAGES)) {
    it(`renders the 80% and 100% notices in ${locale} with the figures and the billing link`, () => {
      const warn = compose(copy, input(80), TO);
      const full = compose(copy, input(100), TO);
      expect(warn.subject).not.toBe(full.subject);
      for (const mail of [warn, full]) {
        expect(mail.subject).not.toMatch(/\{\{?\w+\}?\}/);
        expect(mail.body).not.toMatch(/\{\{?\w+\}?\}/);
        expect(mail.body).toContain('6,000');
        expect(mail.body).toContain('https://app.example/settings/billing');
      }
      expect(warn.body).toContain('1,200');
    });
  }

  it('only the 100% notice says paid models are paused and how to continue', () => {
    const copy = EMAIL_MESSAGES.en;
    expect(compose(copy, input(100), TO).body).toContain(copy.creditCap.impact100);
    expect(compose(copy, input(80), TO).body).not.toContain(copy.creditCap.impact100);
  });
});
