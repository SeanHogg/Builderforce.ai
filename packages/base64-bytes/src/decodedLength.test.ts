/** `base64DecodedLength`: the decoded size of base64, known without decoding it. */
import { describe, expect, it } from 'vitest';
import { base64DecodedLength, bytesToBase64 } from './index';

describe('base64DecodedLength', () => {
  it('matches the real decoded length for every padding shape', () => {
    for (const n of [0, 1, 2, 3, 4, 5, 6, 100, 1001]) {
      const bytes = new Uint8Array(n).fill(7);
      expect(base64DecodedLength(bytesToBase64(bytes))).toBe(n);
    }
  });

  it('accepts unpadded input', () => {
    expect(base64DecodedLength('aGk')).toBe(2);
    expect(base64DecodedLength('aA')).toBe(1);
  });

  it('ignores whitespace anywhere, including around the padding', () => {
    expect(base64DecodedLength('aG k=\n')).toBe(2);
    expect(base64DecodedLength('aA = =\r\n')).toBe(1);
    expect(base64DecodedLength('  \n ')).toBe(0);
  });

  it('skips a data URL prefix', () => {
    expect(base64DecodedLength('data:image/png;base64,aGk=')).toBe(2);
    expect(base64DecodedLength('data:text/plain;base64,')).toBe(0);
  });

  it('is 0 for the empty string and never negative', () => {
    expect(base64DecodedLength('')).toBe(0);
    expect(base64DecodedLength('=')).toBe(0);
  });
});
