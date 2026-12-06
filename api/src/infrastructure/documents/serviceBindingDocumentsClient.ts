/**
 * The documents port over a Cloudflare service binding (`env.DOCUMENTS`, wrangler.toml `[[services]]`).
 *
 * No public endpoint and no auth hop: the binding IS the credential. Requests are the contract's transport (a binary body
 * plus an `x-document-request` header, `encodeDocumentRequest`), never base64 in JSON. A refusal arrives as `{ code, message }`
 * with a 4xx status and is rethrown as the SAME domain error class the callers already catch.
 */

import {
  DOCUMENT_OUTCOME_HEADER, DocumentError, DocumentErrorBodySchema, DocxSourceUnusableError, ExtractResultSchema, WatermarkError, WATERMARK_OUTCOMES, encodeDocumentRequest,
  type ExtractRequest, type ExtractResult, type WatermarkRequest, type WatermarkResult, type RenderRequest,
} from '@builderforce/document-contract';
import type { DocumentsPort } from '../../application/documents/DocumentsPort';
import { ServiceUnavailableError } from '../../domain/shared/errors';

/** The host is arbitrary: a service binding routes by binding, not by name. */
const ORIGIN = 'https://documents.internal';

const unavailable = (cause?: unknown): ServiceUnavailableError =>
  new ServiceUnavailableError('The documents service is unavailable.', { code: 'documents_unavailable', ...(cause === undefined ? {} : { cause }) });

/** `{ code, message }` + status → the domain error class that name has always meant. */
async function errorFrom(res: Response): Promise<Error> {
  const body = DocumentErrorBodySchema.safeParse(await res.json().catch(() => null));
  if (!body.success) return unavailable(new Error(`documents answered ${res.status} with an unreadable body`));
  const { code, message } = body.data;
  if (code === 'DOCX_SOURCE_UNUSABLE') return new DocxSourceUnusableError(message);
  if (code.startsWith('WATERMARK_')) return new WatermarkError(message, res.status);
  return new DocumentError(code, message, res.status);
}

export function createServiceBindingDocumentsClient(binding: Pick<Fetcher, 'fetch'>): DocumentsPort {
  async function call(path: string, request: object, bytes?: Uint8Array): Promise<Response> {
    const { headers, body } = encodeDocumentRequest(request, bytes);
    let res: Response;
    try {
      res = await binding.fetch(`${ORIGIN}${path}`, { method: 'POST', headers, body });
    } catch (error) {
      throw unavailable(error);
    }
    if (!res.ok) throw await errorFrom(res);
    return res;
  }

  return {
    async render(request: RenderRequest, source?: Uint8Array): Promise<Uint8Array> {
      return new Uint8Array(await (await call('/render', request, source)).arrayBuffer());
    },

    async watermark(bytes: Uint8Array, request: WatermarkRequest): Promise<WatermarkResult> {
      const res = await call('/watermark', request, bytes);
      const outcome = WATERMARK_OUTCOMES.find((candidate) => candidate === res.headers.get(DOCUMENT_OUTCOME_HEADER));
      if (!outcome) throw unavailable(new Error(`documents answered /watermark without a valid ${DOCUMENT_OUTCOME_HEADER}`));
      return { bytes: new Uint8Array(await res.arrayBuffer()), outcome };
    },

    async extract(bytes: Uint8Array, request: ExtractRequest): Promise<ExtractResult> {
      const parsed = ExtractResultSchema.safeParse(await (await call('/extract', request, bytes)).json().catch(() => null));
      if (!parsed.success) throw unavailable(new Error('documents answered /extract with an unreadable body'));
      return parsed.data;
    },
  };
}
