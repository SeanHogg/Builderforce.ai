import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from './sha256.js';

const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const EMPTY = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

describe('sha256Hex', () => {
  it('hashes a string, a Uint8Array and an ArrayBuffer of the same bytes alike', async () => {
    const bytes = new Uint8Array([97, 98, 99]);
    for (const data of ['abc', bytes, bytes.buffer]) expect(await sha256Hex(data)).toBe(ABC);
    expect(await sha256Hex('')).toBe(EMPTY);
  });

  it('hashes only the bytes a view covers, not its whole buffer', async () => {
    const buffer = new Uint8Array([0, 0, 97, 98, 99, 0, 0, 0]).buffer;
    expect(await sha256Hex(new Uint8Array(buffer, 2, 3))).toBe(ABC);
    expect(await sha256Hex(new DataView(buffer, 2, 3))).toBe(ABC);
  });

  it('regression: the entry imports nothing, so a page that hashes a clip never loads the scanner', () => {
    expect(readFileSync(new URL('./sha256.ts', import.meta.url), 'utf8')).not.toMatch(/^\s*(?:import|export)\b.*\bfrom\b/m);
  });
});
