/** The GLB container (glTF 2.0 §4): a JSON chunk and one binary chunk, in and out. */

import { base64ToBytes } from '@builderforce/base64-bytes';

export const GLB_MAGIC = 0x46546c67; // 'glTF'
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;

export interface GlbParts {
  json: string;
  bin: Uint8Array | null;
}

/** Split a GLB into its chunks, or null when it is not one (or its JSON is missing or cut short). */
export function readGlb(data: ArrayBuffer): GlbParts | null {
  if (data.byteLength < HEADER_BYTES + CHUNK_HEADER_BYTES) return null;
  const view = new DataView(data);
  if (view.getUint32(0, true) !== GLB_MAGIC) return null;
  let json: string | null = null;
  let bin: Uint8Array | null = null;
  for (let offset = HEADER_BYTES; offset + CHUNK_HEADER_BYTES <= data.byteLength;) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const start = offset + CHUNK_HEADER_BYTES;
    if (start + length > data.byteLength) break;
    const chunk = new Uint8Array(data, start, length);
    if (type === JSON_CHUNK && json === null) json = new TextDecoder().decode(chunk);
    else if (type === BIN_CHUNK && bin === null) bin = chunk;
    offset = start + length + ((4 - (length % 4)) % 4);
  }
  return json ? { json, bin } : null;
}

const padded = (length: number): number => length + ((4 - (length % 4)) % 4);

/** Write a GLB. */
export function writeGlb(json: unknown, bin: Uint8Array): ArrayBuffer {
  const { glb, bin: room } = glbWithRoom(JSON.stringify(json), bin.byteLength);
  room.set(bin);
  return glb;
}

/**
 * A GLB with its JSON written and room for so many bytes of binary, to be filled in where they will stay. The JSON is padded with spaces
 * and the binary with zeros, as the container asks.
 */
export function glbWithRoom(json: string, length: number): { glb: ArrayBuffer; bin: Uint8Array } {
  const text = new TextEncoder().encode(json);
  const jsonLength = padded(text.byteLength);
  const binLength = padded(length);
  const withBin = length > 0;
  const total = HEADER_BYTES + CHUNK_HEADER_BYTES + jsonLength + (withBin ? CHUNK_HEADER_BYTES + binLength : 0);
  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  view.setUint32(0, GLB_MAGIC, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(HEADER_BYTES, jsonLength, true);
  view.setUint32(HEADER_BYTES + 4, JSON_CHUNK, true);
  const jsonStart = HEADER_BYTES + CHUNK_HEADER_BYTES;
  bytes.fill(0x20, jsonStart, jsonStart + jsonLength);
  bytes.set(text, jsonStart);
  if (!withBin) return { glb: out, bin: bytes.subarray(total) };
  const binStart = jsonStart + jsonLength + CHUNK_HEADER_BYTES;
  view.setUint32(binStart - CHUNK_HEADER_BYTES, binLength, true);
  view.setUint32(binStart - 4, BIN_CHUNK, true);
  return { glb: out, bin: bytes.subarray(binStart) };
}

const DATA_URI = /^data:([^,;]*)[^,]*;base64,/i;
const NOT_BASE64 = /[^A-Za-z0-9+/\s]/;
const PADDING = /^={1,2}\s*$/;

/** Base64 letters and blanks, then at most two `=`. Each character is looked at once or twice, however long the text is. */
function isBase64(text: string): boolean {
  const end = text.search(NOT_BASE64);
  return end < 0 || PADDING.test(text.slice(end));
}

/** The bytes and media type of a base64 `data:` URI, or null for any other URI (an address is never followed) or a broken one. */
export function dataUriBytes(uri: string): { bytes: Uint8Array; mimeType: string } | null {
  const head = DATA_URI.exec(uri.slice(0, 1024));
  if (!head) return null;
  const payload = uri.slice(head[0].length);
  if (!isBase64(payload)) return null;
  const letters = payload.replace(/[\s=]+/g, '');
  return letters.length % 4 === 1 ? null : { bytes: base64ToBytes(letters), mimeType: head[1]!.toLowerCase() };
}
