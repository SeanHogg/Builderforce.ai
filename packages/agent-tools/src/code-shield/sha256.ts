/**
 * `@builderforce/agent-tools/code-shield/sha256`: the digest the signature check matches on, as an entry of its own so a page that only
 * needs a file's hash does not load the scanner. Over WebCrypto; no imports.
 */

/** SHA-256 as 64 lowercase hex characters: of a string's UTF-8 bytes, a buffer, or exactly the bytes a view covers. */
export async function sha256Hex(data: string | ArrayBuffer | ArrayBufferView): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
