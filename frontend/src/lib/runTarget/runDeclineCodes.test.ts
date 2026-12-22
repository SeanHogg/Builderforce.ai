import { describe, expect, it } from 'vitest';
import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { isRunDeclineCode, RUN_DECLINE_CODES } from './runTarget';

describe('RUN_DECLINE_CODES', () => {
  it('regression: every decline code is worded in all five catalogs (the stopped card words it, never shows the code)', () => {
    for (const catalog of [en, de, es, fr, zh]) {
      const reasons = (catalog as { livePreview: { reason: Record<string, string> } }).livePreview.reason;
      for (const code of RUN_DECLINE_CODES) {
        expect(typeof reasons[code], code).toBe('string');
        expect(reasons[code]).not.toBe(code);
      }
    }
  });

  it('isRunDeclineCode accepts only listed codes', () => {
    expect(isRunDeclineCode('runtimeUnavailable')).toBe(true);
    expect(isRunDeclineCode('checksFailed')).toBe(false);
    expect(isRunDeclineCode(undefined)).toBe(false);
  });
});
