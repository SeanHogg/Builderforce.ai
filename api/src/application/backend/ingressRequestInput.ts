/**
 * What an ingress-dispatched handler may read from the inbound request: the body
 * (size-capped and parsed) and the allow-listed headers. Used by
 * `dispatchIngressRequest` (ingress.ts) and, for the parsed body's signature
 * inputs, `verifyIngressRequest` (ingressVerification.ts).
 */

import { reportCaughtError } from '../observability/caughtErrorReporter';

/** Headers a handler template may read. An allow-list, so an author cannot
 *  accidentally echo an Authorization header or a provider signature into a
 *  reply that goes back out over SMS. */
const READABLE_HEADERS = new Set([
  'content-type',
  'user-agent',
  'x-forwarded-for',
  'cf-connecting-ip',
  'cf-ipcountry',
  'accept-language',
]);

/** Inbound bodies are capped well below a webhook's realistic size — an oversized
 *  body on a public endpoint is an attack, not a message. */
const MAX_BODY_BYTES = 128 * 1024;

export interface ParsedBody {
  body: Record<string, unknown>;
  formParams: Array<[string, string]>;
  rawBody: string;
  isForm: boolean;
}

/** The request's headers filtered to {@link READABLE_HEADERS}. */
export function readableHeaders(request: Request): Record<string, string> {
  return Object.fromEntries([...request.headers.entries()].filter(([k]) => READABLE_HEADERS.has(k.toLowerCase())));
}

/**
 * The body as text, or null past {@link MAX_BODY_BYTES}. A declared `content-length`
 * over the cap is refused before a byte is read; otherwise the stream is read with a
 * running count and cancelled the moment it passes the cap, so an oversized (or
 * undeclared, chunked) body is never buffered whole.
 */
async function cappedText(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      // The refusal is the answer either way; a failed cancel is reported, not hidden.
      await reader.cancel().catch((error: unknown) => reportCaughtError(error, { source: 'application/backend/ingressRequestInput.ts', operation: 'cancelOversizedBody' }));
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

export async function readBody(request: Request): Promise<ParsedBody | { tooLarge: true }> {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return { body: {}, formParams: [], rawBody: '', isForm: false };
  }
  const raw = await cappedText(request);
  if (raw === null) return { tooLarge: true };

  const contentType = request.headers.get('content-type') ?? '';
  const isForm = contentType.includes('application/x-www-form-urlencoded');
  if (isForm) {
    const formParams = [...new URLSearchParams(raw).entries()];
    const body: Record<string, unknown> = {};
    // Last value wins for the scope object (a template wants ONE value), while
    // `formParams` keeps every occurrence because the signature is computed over
    // all of them.
    for (const [k, v] of formParams) body[k] = v;
    return { body, formParams, rawBody: raw, isForm: true };
  }
  if (!raw) return { body: {}, formParams: [], rawBody: '', isForm: false };
  try {
    const parsed = JSON.parse(raw);
    return {
      body: parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : { value: parsed },
      formParams: [],
      rawBody: raw,
      isForm: false,
    };
  } catch {
    return { body: { raw }, formParams: [], rawBody: raw, isForm: false };
  }
}
