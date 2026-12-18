/**
 * Bytes ↔ base64, both directions, plus the URL-safe (base64url, unpadded) spelling —
 * written ONCE for the API, the Worker and the web client. `btoa`/`atob` speak
 * "binary strings", so every caller used to hand-roll the byte loop around them.
 *
 * Encoding goes in 32 KiB chunks: `String.fromCharCode(...bytes)` over a WHOLE large
 * buffer (a 2 MB attachment) exceeds the engine's argument limit and throws
 * `RangeError: Maximum call stack size exceeded`.
 *
 * Pure and dependency-free: `btoa`/`atob` are globals in every runtime this ships to
 * (Workers, Node 18+, browsers, vitest).
 */

/** Anything that is bytes: a buffer, or a view over one (typed array, DataView). */
export type ByteInput = ArrayBuffer | ArrayBufferView;

const CHUNK = 0x8000;

/** `input` as a `Uint8Array` over the SAME memory (no copy): a view keeps its offset and length. */
export function asUint8(input: ByteInput): Uint8Array {
  if (input instanceof Uint8Array) return input;
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  return new Uint8Array(input);
}

/** Standard base64 (RFC 4648 §4), padded. */
export function bytesToBase64(input: ByteInput): string {
  const bytes = asUint8(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(binary);
}

/**
 * Inverse of {@link bytesToBase64}. Ignores whitespace and accepts unpadded input.
 * Throws on input that is not base64 (as `atob` does); callers that tolerate junk catch.
 */
export function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const clean = value.replace(/\s+/g, '');
  const binary = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/**
 * The byte length `b64` decodes to, known WITHOUT decoding (or copying) it: whitespace and control characters are
 * ignored, `=` padding is subtracted, unpadded input is fine, and a `data:...,` URL prefix is skipped. An estimate for
 * budgets — it does not validate the alphabet (callers that must reject junk check that themselves).
 */
export function base64DecodedLength(b64: string): number {
  let start = 0;
  if (b64.startsWith('data:')) {
    const comma = b64.indexOf(',');
    if (comma >= 0) start = comma + 1;
  }
  let significant = 0;
  for (let i = start; i < b64.length; i++) if (b64.charCodeAt(i) > 0x20) significant++;
  if (significant === 0) return 0;
  let padding = 0;
  let end = b64.length - 1;
  while (end >= start && b64.charCodeAt(end) <= 0x20) end--;
  if (end >= start && b64[end] === '=') {
    padding = 1;
    end--;
    while (end >= start && b64.charCodeAt(end) <= 0x20) end--;
    if (end >= start && b64[end] === '=') padding = 2;
  }
  return Math.max(0, Math.floor((significant * 3) / 4) - padding);
}

/** base64url (RFC 4648 §5), UNPADDED — what JWS, PKCE and Gmail's `raw` all specify. */
export function bytesToBase64Url(input: ByteInput): string {
  return bytesToBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Inverse of {@link bytesToBase64Url}. Tolerates padding and standard base64. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  return base64ToBytes(value.replace(/-/g, '+').replace(/_/g, '/'));
}
