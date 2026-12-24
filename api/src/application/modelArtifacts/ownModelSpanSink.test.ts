import { afterEach, describe, expect, it, vi } from 'vitest';
import { newOwnModelTraceId } from './ownModelSpanSink';

describe('newOwnModelTraceId', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is a 32-hex W3C trace id', () => {
    expect(newOwnModelTraceId()).toMatch(/^[0-9a-f]{32}$/);
  });

  it('regression: draws from crypto.getRandomValues, never Math.random, and keeps every byte exactly', () => {
    const random = vi.spyOn(Math, 'random');
    vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      const bytes = array as unknown as Uint8Array;
      for (let i = 0; i < bytes.length; i++) bytes[i] = i === 0 ? 0xff : i;
      return array;
    });
    expect(newOwnModelTraceId()).toBe('ff0102030405060708090a0b0c0d0e0f');
    expect(random).not.toHaveBeenCalled();
  });
});
