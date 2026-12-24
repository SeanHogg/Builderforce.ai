import { describe, expect, it } from 'vitest';
import { snapshotPriceBook } from './snapshotPriceBook.js';
import { DEFAULT_MODELS, defaultModelFor } from './defaultModels.js';

describe('defaultModelFor', () => {
  it('regression: uses available gateway models for the browser, chat and prompt writer', () => {
    expect(defaultModelFor('browserAgent')).toBe('anthropic/claude-haiku-5.5');
    expect(defaultModelFor('chat')).toBe('openai/gpt-4o-mini');
    expect(defaultModelFor('adminPromptWriter')).toBe('anthropic/claude-sonnet-5.6');
  });

  it('can price every default offline from the shipped provider catalog', () => {
    const book = snapshotPriceBook();
    for (const id of Object.values(DEFAULT_MODELS)) expect(book.priceOf(id), id).toBeDefined();
  });

  it('answers a gateway id for every role', () => {
    for (const role of Object.keys(DEFAULT_MODELS) as Array<keyof typeof DEFAULT_MODELS>) {
      expect(defaultModelFor(role)).toMatch(/^[a-z-]+\/[\w.:-]+$/);
    }
  });
});
