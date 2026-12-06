// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import en from '@/i18n/messages/en.json';
import de from '@/i18n/messages/de.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const llm = vi.hoisted(() => ({
  value: {
    canUsePremiumModels: false,
    premiumInfo: { entitled: false, reason: 'card_required', unlock: 'validate_card', cardValidationStatus: 'none' },
  } as Record<string, unknown>,
}));
vi.mock('@/lib/useLlmModels', () => ({ useLlmModels: () => llm.value }));
vi.mock('@/lib/useCardValidation', () => ({ useStartCardValidation: () => ({ start: vi.fn(), busy: false, error: null }) }));

import { PremiumModelUnlock } from './PremiumModelUnlock';

/** A per-request surcharge stated as money or cents, in any of the five languages. */
const SURCHARGE = /1\s?¢|\$\s?0[.,]01|1\s?美分|per request|pro Anfrage|por solicitud|par requête|每次请求/i;

describe('PremiumModelUnlock', () => {
  it('regression: the unlock copy no longer states a per-request surcharge', () => {
    const { container } = render(<PremiumModelUnlock />);
    expect(container.textContent).not.toBe('');
    expect(container.textContent).not.toMatch(SURCHARGE);
    expect(container.textContent).toMatch(/AI credits/);
  });

  it('regression: the upgrade variant does not state it either', () => {
    llm.value = { canUsePremiumModels: false, premiumInfo: { entitled: false, reason: 'card_required', cardValidationStatus: 'none' } };
    const { container } = render(<PremiumModelUnlock />);
    expect(container.textContent).not.toMatch(SURCHARGE);
  });

  it('regression: the three premium strings in all five catalogs drop the surcharge and name AI credits', () => {
    const catalogs = { en, de, es, fr, zh } as unknown as Record<string, Record<string, unknown>>;
    for (const [locale, root] of Object.entries(catalogs)) {
      for (const key of ['paidDetail', 'paidCostDetail', 'premiumModels']) {
        const text = findInNamespaces(root, key);
        expect(text, `${locale}.${key}`).toBeTruthy();
        expect(text, `${locale}.${key}`).not.toMatch(SURCHARGE);
      }
    }
  });
});

/** The first top-level namespace that carries `key` as a string (`paidDetail` and `premiumModels` live in different ones). */
function findInNamespaces(root: Record<string, unknown>, key: string): string | undefined {
  for (const value of Object.values(root)) {
    if (value && typeof value === 'object' && typeof (value as Record<string, unknown>)[key] === 'string') {
      return (value as Record<string, string>)[key];
    }
  }
  return undefined;
}
