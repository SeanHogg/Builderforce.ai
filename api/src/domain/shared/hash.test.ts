import { describe, expect, it } from 'vitest';
import { sha256Bytes, sha256Hex, sha256HexBytes } from './hash';

const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

describe('sha256Bytes', () => {
  it('is the raw 32-byte digest of the known vector', async () => {
    const digest = await sha256Bytes(new TextEncoder().encode('a'));
    expect(digest.byteLength).toBe(32);
    expect(hex(digest)).toBe('ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb');
  });

  it('agrees with the hex helpers', async () => {
    const bytes = new TextEncoder().encode('builderforce');
    expect(hex(await sha256Bytes(bytes))).toBe(await sha256HexBytes(bytes));
    expect(hex(await sha256Bytes(bytes))).toBe(await sha256Hex('builderforce'));
  });
});
