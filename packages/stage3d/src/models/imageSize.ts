/**
 * How big a picture is, read from its header: a texture is judged before anything decodes it. So the size must be the one a decoder uses.
 * A header that is not built as its format asks gives none, and the picture is refused, in a stored file too.
 */

export interface ImageSize {
  width: number;
  height: number;
}

const ascii = (bytes: Uint8Array, at: number, text: string): boolean =>
  at + text.length <= bytes.length && [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

const holds = (bytes: Uint8Array, at: number, values: readonly number[]): boolean => values.every((value, i) => bytes[at + i] === value);

/** The whole signature, then the length and the name of the first chunk. */
const PNG_START = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52];

const pngSize = (bytes: Uint8Array, view: DataView): ImageSize | null =>
  (bytes.length >= 24 && holds(bytes, 0, PNG_START) ? { width: view.getUint32(16), height: view.getUint32(20) } : null);

/** The start-of-frame markers, which carry the size; C4, C8 and CC in the same range are tables. */
const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** The other markers a picture may have before that: tables, a restart interval, application data and comments. Each is followed by its length. */
const hasLength = (marker: number): boolean => [0xc4, 0xcc, 0xdb, 0xdd, 0xfe].includes(marker) || (marker >= 0xe0 && marker <= 0xef);

/** Segments looked at before the one with the size: far more than a camera or an editor writes. */
const JPEG_SEGMENTS = 4_096;
/** The bytes of a length itself, which it counts too. */
const LENGTH_BYTES = 2;

function jpegSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let at = 2, seen = 0; at + 9 <= bytes.length && seen < JPEG_SEGMENTS; seen += 1) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    if (isFrame(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    const length = view.getUint16(at + 2);
    if (!hasLength(marker) || length < LENGTH_BYTES) return null;
    at += 2 + length;
  }
  return null;
}

const uint24 = (bytes: Uint8Array, at: number): number => bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16);

function webpSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (bytes.length < 30 || !ascii(bytes, 0, 'RIFF') || !ascii(bytes, 8, 'WEBP')) return null;
  if (ascii(bytes, 12, 'VP8X')) return { width: uint24(bytes, 24) + 1, height: uint24(bytes, 27) + 1 };
  if (ascii(bytes, 12, 'VP8L')) {
    const packed = view.getUint32(21, true);
    // Its signature, and the version in the last three bits.
    return bytes[20] === 0x2f && packed >>> 29 === 0 ? { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 } : null;
  }
  // A whole frame, and its start code.
  return ascii(bytes, 12, 'VP8 ') && (bytes[20]! & 1) === 0 && holds(bytes, 23, [0x9d, 0x01, 0x2a]) ? { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff } : null;
}

const READERS = [
  { mimeType: 'image/png', size: pngSize },
  { mimeType: 'image/jpeg', size: jpegSize },
  { mimeType: 'image/webp', size: webpSize },
] as const;

/** The size and real type of a PNG, JPEG or WebP (what a GLB may embed), or null for anything else or a broken header. */
export function imageHeader(bytes: Uint8Array): (ImageSize & { mimeType: string }) | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const { mimeType, size } of READERS) {
    const found = size(bytes, view);
    if (found) return found.width > 0 && found.height > 0 ? { ...found, mimeType } : null;
  }
  return null;
}
