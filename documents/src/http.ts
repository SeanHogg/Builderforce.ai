import type { Context } from 'hono';
import { DocumentError, DOCUMENT_REQUEST_HEADER, decodeDocumentRequest } from '@builderforce/document-contract';
import type { ZodType } from 'zod';
import type { Env } from './env';

export type DocumentsContext = Context<{ Bindings: Env }>;

/**
 * The request body, refused as `PAYLOAD_TOO_LARGE` when it is over `maxBytes` — checked against the declared length first so
 * an oversized body is never pulled into memory, then again against what actually arrived.
 */
export async function readBody(c: DocumentsContext, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(c.req.header('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new DocumentError('PAYLOAD_TOO_LARGE', 'The request body is too large.');
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length > maxBytes) throw new DocumentError('PAYLOAD_TOO_LARGE', 'The request body is too large.');
  return bytes;
}

/** Read and validate a request: the envelope from `x-document-request`, the content and bytes from the body. */
export async function readDocumentRequest<T>(c: DocumentsContext, schema: ZodType<T>, maxBytes: number): Promise<{ request: T; bytes: Uint8Array }> {
  return decodeDocumentRequest(schema, c.req.header(DOCUMENT_REQUEST_HEADER), await readBody(c, maxBytes));
}

/** Bytes as a response. Copied into a fresh buffer so a subarray view never leaks the bytes around it. */
export function bytesResponse(bytes: Uint8Array, contentType: string, headers: Record<string, string> = {}): Response {
  const body = new Uint8Array(bytes.length);
  body.set(bytes);
  return new Response(body, { headers: { 'content-type': contentType, 'content-length': String(body.length), ...headers } });
}
