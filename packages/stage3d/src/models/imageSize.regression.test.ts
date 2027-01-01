/** The size a picture is judged by is the one it is decoded at, so a header that is not built as its format asks gives none. */
import { describe, expect, it } from 'vitest';
import { openModel } from './__fixtures__/atOnce';
import { dataUri, pngBytes, refusalOf, triangleGlb } from './__fixtures__/modelFiles';
import { imageHeader } from './imageSize';

const letters = (text: string): number[] => [...text].map((letter) => letter.charCodeAt(0));
/** A JPEG 20 wide and 10 high, with these segments before the one that says so. */
const jpeg = (...segments: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...segments.flat(), 0xff, 0xc0, 0, 17, 8, 0, 10, 0, 20, 3, 0, 0]);
const webp = (kind: string, ...body: number[]): Uint8Array => {
  const bytes = new Uint8Array(32);
  bytes.set([...letters('RIFF'), 24, 0, 0, 0, ...letters(`WEBP${kind}`), 12, 0, 0, 0, ...body]);
  return bytes;
};
const changed = (bytes: Uint8Array, at: number, value: number): Uint8Array => bytes.map((byte, index) => (index === at ? value : byte));
/** 20 × 10: fourteen bits for each side less one, then the opacity and the version. */
const LOSSLESS = webp('VP8L', 0x2f, 19, 0x40, 2, 0);
const LOSSY = webp('VP8 ', 0x10, 0, 0, 0x9d, 0x01, 0x2a, 20, 0, 10, 0);
const PNG = pngBytes(20, 10);

describe('the size of a picture', () => {
  it.each<[string, Uint8Array]>([
    ['a PNG', PNG],
    ['a JPEG with application data, a comment, tables and filling before it', jpeg([0xff, 0xe0, 0, 4, 1, 2], [0xff, 0xfe, 0, 2], [0xff, 0xff, 0xdb, 0, 3, 0], [0xff, 0xdd, 0, 4, 0, 0])],
    ['a lossless WebP', LOSSLESS],
    ['a lossy WebP', LOSSY],
  ])('is read from %s', (_what, bytes) => {
    expect(imageHeader(bytes)).toMatchObject({ width: 20, height: 10 });
  });

  it.each<[string, Uint8Array]>([
    ['a JPEG with a marker before it that carries no length', jpeg([0xff, 0x01, 0, 2])],
    ['a JPEG with a restart before it', jpeg([0xff, 0xd0, 0, 2])],
    ['a JPEG whose picture data begins before it', jpeg([0xff, 0xda, 0, 2])],
    ['a JPEG with a length that does not count itself', jpeg([0xff, 0xfe, 0, 1])],
    ['a PNG with another signature', changed(PNG, 5, 0)],
    ['a PNG whose first part has another length', changed(PNG, 11, 14)],
    ['a lossless WebP with another signature', changed(LOSSLESS, 20, 0)],
    ['a lossless WebP of a later version', changed(LOSSLESS, 24, 0x20)],
    ['a lossy WebP that does not begin with a whole picture', changed(LOSSY, 20, 0x11)],
    ['a lossy WebP without its start code', changed(LOSSY, 23, 0)],
  ])('regression: is not guessed for %s, and a model with it is refused, also a stored one', (_what, bytes) => {
    expect(imageHeader(bytes)).toBeNull();
    const data = triangleGlb({ images: [{ uri: dataUri(bytes, 'image/png') }] });
    expect(refusalOf(() => openModel({ data })).code).toBe('unreadable-texture');
    expect(refusalOf(() => openModel({ data }, { stored: true, asPiece: true })).code).toBe('unreadable-texture');
  });
});
