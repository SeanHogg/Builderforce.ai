import { watermarkDocument } from '@builderforce/documents';
import {
  DOCUMENT_OUTCOME_HEADER, DocumentError, MAX_DOCUMENT_UPLOAD_BYTES, WatermarkRequestSchema,
} from '@builderforce/document-contract';
import { bytesResponse, readDocumentRequest, type DocumentsContext } from '../http';

/**
 * POST /watermark — stamp the body's document with who is reading it. The answer's bytes are the document (stamped, or
 * untouched when its mime cannot carry a stamp) and `x-document-outcome` says which; an unreadable PDF is a
 * `WATERMARK_UNREADABLE`, never an unstamped copy.
 */
export async function handleWatermark(c: DocumentsContext): Promise<Response> {
  const { request, bytes } = await readDocumentRequest(c, WatermarkRequestSchema, MAX_DOCUMENT_UPLOAD_BYTES + 64 * 1024);
  if (bytes.length > MAX_DOCUMENT_UPLOAD_BYTES) throw new DocumentError('WATERMARK_TOO_LARGE', 'This document is too large to watermark.');
  const result = await watermarkDocument(bytes, request.mime, request.label, request.context ?? '');
  return bytesResponse(result.bytes, request.mime ?? 'application/octet-stream', { [DOCUMENT_OUTCOME_HEADER]: result.outcome });
}
