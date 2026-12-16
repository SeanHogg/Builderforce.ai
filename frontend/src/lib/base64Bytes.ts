/**
 * Bytes ↔ base64, both directions, plus the URL-safe (base64url, unpadded) spelling.
 *
 * The implementation is `@builderforce/base64-bytes` — the ONE codec the web client and
 * the API share. This module only keeps the path a dozen frontend files import it by.
 */

export { base64ToBytes, base64UrlToBytes, bytesToBase64, bytesToBase64Url } from '@builderforce/base64-bytes';
