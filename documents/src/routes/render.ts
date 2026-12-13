import { renderDocument } from '@builderforce/documents';
import {
  DocumentError, MAX_DOCX_SOURCE_BYTES, MAX_REQUEST_BODY_BYTES, RENDER_CONTENT_TYPES, RenderRequestSchema, enforceRenderLimits,
} from '@builderforce/document-contract';
import { bytesResponse, readDocumentRequest, type DocumentsContext } from '../http';

/**
 * POST /render — one document, written from content. The limits (`enforceRenderLimits`, the source-docx ceiling) are
 * enforced HERE, so every caller shares them whatever it checked first.
 */
export async function handleRender(c: DocumentsContext): Promise<Response> {
  const { request, bytes } = await readDocumentRequest(c, RenderRequestSchema, MAX_REQUEST_BODY_BYTES);
  enforceRenderLimits(request);
  if (request.format === 'docx' && request.useSource && bytes.length > MAX_DOCX_SOURCE_BYTES) {
    throw new DocumentError('PAYLOAD_TOO_LARGE', 'The source document is too large to edit.');
  }
  try {
    return bytesResponse(await renderDocument(request, bytes), RENDER_CONTENT_TYPES[request.format]);
  } catch (error) {
    // A DocumentError (an unusable .docx source) is already a typed answer. Slides are the one format whose failure was
    // always reported as a refused request, with the library's own message, rather than a crash.
    if (error instanceof DocumentError || request.format !== 'pptx') throw error;
    throw new DocumentError('RENDER_FAILED', error instanceof Error ? error.message : 'render failed', undefined, { cause: error });
  }
}
