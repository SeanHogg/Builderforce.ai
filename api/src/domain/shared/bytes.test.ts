import { describe, expect, it } from 'vitest';
import {
  base64ToBytes, utf8ToBase64, base64UrlDecode, base64UrlEncode, base64UrlToBytes, bytesToBase64, bytesToBase64Url,
  bytesToHex, hexToBytes, randomBase64Url, randomHex,
} from './bytes';

describe('bytes', () => {
  const sample = new Uint8Array([0, 1, 15, 16, 127, 128, 251, 255]);

  it('round-trips hex', () => {
    expect(bytesToHex(sample)).toBe('00010f107f80fbff');
    expect(hexToBytes('00010F107F80FBFF')).toEqual(sample);
    expect(bytesToHex(sample.buffer)).toBe('00010f107f80fbff');
  });

  it('fails closed on malformed hex', () => {
    expect(hexToBytes('abc')).toEqual(new Uint8Array());
    expect(hexToBytes('zz')).toEqual(new Uint8Array());
  });

  it('round-trips base64 and base64url, unpadded', () => {
    expect(bytesToBase64(sample)).toBe('AAEPEH+A+/8=');
    expect(bytesToBase64Url(sample)).toBe('AAEPEH-A-_8');
    expect(base64ToBytes('AAEPEH+A+/8=')).toEqual(sample);
    expect(base64ToBytes('AAEPEH+A+/8')).toEqual(sample);
    expect(base64UrlToBytes('AAEPEH-A-_8')).toEqual(sample);
  });

  it('encodes UTF-8 text, not code units', () => {
    const text = '{"sub":"ü","n":1}';
    expect(base64UrlDecode(base64UrlEncode(text))).toBe(text);
    expect(base64UrlEncode(text)).not.toMatch(/[+/=]/);
  });

  it('survives a large buffer', () => {
    const big = new Uint8Array(2_000_000);
    expect(bytesToBase64(big).length).toBeGreaterThan(0);
  });

  it('issues random tokens of the stated width', () => {
    expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
    expect(randomBase64Url(24)).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(randomHex(16)).not.toBe(randomHex(16));
  });
});

describe('bytes base64 — the one codec', () => {
  it('regression: a multi-megabyte blob round-trips (knowledge index, TTS audio, model upload)', () => {
    const big = new Uint8Array(3 * 1024 * 1024 + 7);
    for (let i = 0; i < big.length; i++) big[i] = (i * 31) & 0xff;
    const back = base64ToBytes(bytesToBase64(big));
    // Compare by hand: a deep toEqual over 3 MB is slow enough to time out a loaded CI runner.
    expect(back.length).toBe(big.length);
    expect(back.every((b, i) => b === big[i])).toBe(true);
  });

  it('regression: decoding tolerates missing padding and whitespace', () => {
    expect(base64ToBytes('AQID')).toEqual(new Uint8Array([1, 2, 3]));
    expect(base64ToBytes('AQI')).toEqual(new Uint8Array([1, 2]));
    expect(base64ToBytes(' AQ\nI= ')).toEqual(new Uint8Array([1, 2]));
  });
});

describe('bytes base64 — chunking and text', () => {
  it('regression: a buffer larger than one 32 KiB chunk round-trips, as does a view with an offset', () => {
    const big = new Uint8Array(0x8000 * 2 + 5).map((_, i) => (i * 7) & 0xff);
    expect(base64ToBytes(bytesToBase64(big))).toEqual(big);
    const view = big.subarray(3, 0x8000 + 10);
    expect(base64ToBytes(bytesToBase64(view))).toEqual(new Uint8Array(view));
  });

  it('utf8ToBase64 encodes non-latin1 text that btoa alone rejects', () => {
    expect(utf8ToBase64('héllo ✓')).toBe('aMOpbGxvIOKckw==');
  });
});
