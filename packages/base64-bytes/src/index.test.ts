/** THE bytes <-> base64 codec: round trips, the url-safe spelling, tolerant decoding and large buffers. */
import { describe, expect, it } from 'vitest';
import { base64ToBytes, base64UrlToBytes, bytesToBase64, bytesToBase64Url } from './index';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('bytesToBase64 / base64ToBytes', () => {
  it('round-trips and pads', () => {
    expect(bytesToBase64(bytes(104, 105))).toBe('aGk=');
    expect([...base64ToBytes('aGk=')]).toEqual([104, 105]);
  });

  it('encodes any byte view and a bare ArrayBuffer', () => {
    const buffer = bytes(0, 1, 2, 3).buffer;
    expect(bytesToBase64(buffer)).toBe('AAECAw==');
    expect(bytesToBase64(new DataView(buffer, 1, 2))).toBe('AQI=');
  });

  it('decodes unpadded input and ignores whitespace', () => {
    expect([...base64ToBytes('aGk')]).toEqual([104, 105]);
    expect([...base64ToBytes(' aG\nk= ')]).toEqual([104, 105]);
  });

  it('throws on input that is not base64', () => {
    expect(() => base64ToBytes('a')).toThrow();
  });

  it('encodes a buffer larger than the argument limit without overflowing the stack', () => {
    const big = new Uint8Array(2 * 1024 * 1024).fill(65);
    const encoded = bytesToBase64(big);
    expect(base64ToBytes(encoded).length).toBe(big.length);
  });
});

describe('bytesToBase64Url / base64UrlToBytes', () => {
  it('uses - and _ and drops the padding', () => {
    expect(bytesToBase64Url(bytes(0xfb, 0xff))).toBe('-_8');
    expect([...base64UrlToBytes('-_8')]).toEqual([0xfb, 0xff]);
  });

  it('tolerates padded and standard base64 on decode', () => {
    expect([...base64UrlToBytes('-_8=')]).toEqual([0xfb, 0xff]);
    expect([...base64UrlToBytes('+/8=')]).toEqual([0xfb, 0xff]);
  });
});
