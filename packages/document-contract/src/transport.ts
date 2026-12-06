/**
 * The transport — a binary body plus an `x-document-request` JSON header — and the ONE encoder and decoder both sides use.
 *
 * Payloads are bytes, not base64 inside JSON. The header carries the request's small envelope (base64 of its UTF-8 JSON,
 * because a header value must be a ByteString). A `/render` request also has bulk CONTENT (up to 200k characters of markdown,
 * a deck, a workbook) that cannot ride a header, so it travels in the body ahead of the bytes:
 *
 *   no `content`   body = the document's bytes                        (/watermark, /extract)
 *   `content`      body = u32 BE length | content as UTF-8 JSON | bytes   (/render; bytes only for a .docx source edit)
 *
 * The header's `bulk` flag says which. The decoded request is re-validated against the route's own schema, so a malformed
 * frame is an `INVALID_REQUEST`, never a thrown TypeError.
 */

import type { ZodType } from 'zod';
import { DocumentError } from './errors';

export const DOCUMENT_REQUEST_HEADER = 'x-document-request';
/** How a /watermark answer ended: `stamped` or `not-applicable`. */
export const DOCUMENT_OUTCOME_HEADER = 'x-document-outcome';

const FRAME_PREFIX_BYTES = 4;
const BASE64_CHUNK = 0x8000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface EncodedDocumentRequest {
  headers: Record<string, string>;
  body: Uint8Array;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK) binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK));
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** Build the header and body for a request. `request.content`, when present, is the bulk that goes in the body. */
export function encodeDocumentRequest(request: object, bytes: Uint8Array = new Uint8Array(0)): EncodedDocumentRequest {
  const { content, ...envelope } = request as { content?: unknown };
  const bulk = content !== undefined;
  const header = toBase64(encoder.encode(JSON.stringify(bulk ? { ...envelope, bulk: true } : envelope)));
  const headers = { [DOCUMENT_REQUEST_HEADER]: header, 'content-type': 'application/octet-stream' };
  if (!bulk) return { headers, body: bytes };

  const json = encoder.encode(JSON.stringify(content));
  const body = new Uint8Array(FRAME_PREFIX_BYTES + json.length + bytes.length);
  new DataView(body.buffer).setUint32(0, json.length, false);
  body.set(json, FRAME_PREFIX_BYTES);
  body.set(bytes, FRAME_PREFIX_BYTES + json.length);
  return { headers, body };
}

const invalid = (message: string, cause?: unknown): DocumentError =>
  new DocumentError('INVALID_REQUEST', message, undefined, cause === undefined ? undefined : { cause });

/**
 * Read a request back: the envelope from the header, the content and bytes from the body, validated against `schema`.
 * Throws a {@link DocumentError} (`INVALID_REQUEST`) for a missing header, bad base64/JSON, a short frame or a schema miss.
 */
export function decodeDocumentRequest<T>(
  schema: ZodType<T>,
  headerValue: string | null | undefined,
  body: Uint8Array,
): { request: T; bytes: Uint8Array } {
  if (!headerValue) throw invalid(`The ${DOCUMENT_REQUEST_HEADER} header is required.`);
  let envelope: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(decoder.decode(fromBase64(headerValue)));
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
    envelope = parsed as Record<string, unknown>;
  } catch (error) {
    throw invalid(`The ${DOCUMENT_REQUEST_HEADER} header is not valid base64 JSON.`, error);
  }

  let candidate: Record<string, unknown> = envelope;
  let bytes = body;
  if (envelope.bulk === true) {
    const { bulk: _bulk, ...rest } = envelope;
    if (body.length < FRAME_PREFIX_BYTES) throw invalid('The request body is shorter than its frame prefix.');
    const length = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(0, false);
    if (length > body.length - FRAME_PREFIX_BYTES) throw invalid('The request body is shorter than its declared content.');
    try {
      candidate = { ...rest, content: JSON.parse(decoder.decode(body.subarray(FRAME_PREFIX_BYTES, FRAME_PREFIX_BYTES + length))) };
    } catch (error) {
      throw invalid('The request content is not valid JSON.', error);
    }
    bytes = body.subarray(FRAME_PREFIX_BYTES + length);
  }

  const result = schema.safeParse(candidate);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw invalid(`Invalid request${issue ? `: ${issue.path.join('.') || '(root)'} ${issue.message}` : '.'}`);
  }
  return { request: result.data, bytes };
}
