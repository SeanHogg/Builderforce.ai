/** How big a picture is, read from its header: a texture is judged before anything decodes it. */

export interface ImageSize {
  width: number;
  height: number;
}

const ascii = (bytes: Uint8Array, at: number, text: string): boolean =>
  at + text.length <= bytes.length && [...text].every((letter, i) => bytes[at + i] === letter.charCodeAt(0));

function pngSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  return bytes.length >= 24 && bytes[0] === 0x89 && ascii(bytes, 1, 'PNG') && ascii(bytes, 12, 'IHDR')
    ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
}

/** The start-of-frame markers, which carry the size; C4, C8 and CC in the same range are tables. */
const isFrame = (marker: number): boolean => marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

/** Segments looked at before the one with the size: far more than a camera or an editor writes. */
const JPEG_SEGMENTS = 4_096;

function jpegSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  for (let at = 2, seen = 0; at + 9 <= bytes.length && seen < JPEG_SEGMENTS; seen += 1) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1]!;
    if (marker === 0xff) { at += 1; continue; }
    if (isFrame(marker)) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

const uint24 = (bytes: Uint8Array, at: number): number => bytes[at]! | (bytes[at + 1]! << 8) | (bytes[at + 2]! << 16);

function webpSize(bytes: Uint8Array, view: DataView): ImageSize | null {
  if (bytes.length < 30 || !ascii(bytes, 0, 'RIFF') || !ascii(bytes, 8, 'WEBP')) return null;
  if (ascii(bytes, 12, 'VP8X')) return { width: uint24(bytes, 24) + 1, height: uint24(bytes, 27) + 1 };
  if (ascii(bytes, 12, 'VP8L')) {
    const packed = view.getUint32(21, true);
    return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
  }
  return ascii(bytes, 12, 'VP8 ') ? { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff } : null;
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
