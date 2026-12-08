import { describe, expect, it } from 'vitest';
import { numericChatId } from './numericChatId';

describe('numericChatId', () => {
  it('returns a numeric key unchanged (including 0)', () => {
    expect(numericChatId(42)).toBe(42);
    expect(numericChatId(0)).toBe(0);
  });

  it('regression: a string run key (a canvas session) names no persisted chat', () => {
    expect(numericChatId('session-abc')).toBeUndefined();
    expect(numericChatId('7')).toBeUndefined();
  });

  it('treats null/undefined as no chat', () => {
    expect(numericChatId(null)).toBeUndefined();
    expect(numericChatId(undefined)).toBeUndefined();
  });
});
