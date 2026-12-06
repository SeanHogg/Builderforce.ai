import { describe, expect, it } from 'vitest';
import { EMPTY_PRICE_BOOK, priceBookFromPrices, priceForUsage, tieredPriceOf } from './priceBook.js';

const book = priceBookFromPrices([
  ['google/gemini-2.5-pro', { input: 1.25e-6, output: 10e-6 }],
  ['qwen/qwen4-35b-a3b', { input: 1e-6, output: 2e-6 }],
  ['openai/gpt-4.1', { input: 2e-6, output: 8e-6 }],
]);

describe('priceForUsage', () => {
  it('bills a flat model at its catalog rate at any size', () => {
    expect(priceForUsage(book, 'openai/gpt-4.1', { promptTokens: 1_000_000 })).toEqual({ input: 2e-6, output: 8e-6 });
  });

  it('steps up only ABOVE a long-context boundary (200K for gemini-2.5-pro)', () => {
    expect(priceForUsage(book, 'google/gemini-2.5-pro', { promptTokens: 200_000 })).toEqual({ input: 1.25e-6, output: 10e-6 });
    expect(priceForUsage(book, 'google/gemini-2.5-pro', { promptTokens: 200_001 })).toEqual({ input: 2.5 / 1e6, output: 15 / 1e6 });
  });

  it('normalises an openrouter/ id to its bare catalog id', () => {
    expect(priceForUsage(book, 'openrouter/openai/gpt-4.1', { promptTokens: 10 })).toEqual({ input: 2e-6, output: 8e-6 });
  });

  it('resolves a direct-vendor route id for a platform call (case-insensitive)', () => {
    expect(priceForUsage(book, 'direct/qwen/qwen4-35b-a3b', { promptTokens: 10 })).toEqual({ input: 1e-6, output: 2e-6 });
    expect(priceForUsage(book, 'direct/Qwen/Qwen4-35B-A3B', { promptTokens: 10 })).toEqual({ input: 1e-6, output: 2e-6 });
  });

  it('answers undefined — never zero — for an id the book does not price', () => {
    expect(priceForUsage(book, 'unknown/model', { promptTokens: 10 })).toBeUndefined();
    expect(priceForUsage(book, 'direct/qwen/missing', { promptTokens: 10 })).toBeUndefined();
    expect(priceForUsage(EMPTY_PRICE_BOOK, 'openai/gpt-4.1', { promptTokens: 10 })).toBeUndefined();
  });
});

describe('tieredPriceOf', () => {
  it('attaches the family tiers, and leaves a flat model unchanged', () => {
    expect(tieredPriceOf(book, 'google/gemini-2.5-pro')?.priceTiers?.[0]?.aboveInputTokens).toBe(200_000);
    expect(tieredPriceOf(book, 'openai/gpt-4.1')).toEqual({ input: 2e-6, output: 8e-6 });
  });
});
