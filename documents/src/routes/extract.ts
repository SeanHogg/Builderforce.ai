import { readDocument, zipEntryNames } from '@builderforce/documents';
import {
  DocumentError, ExtractRequestSchema, MAX_DOCUMENT_UPLOAD_BYTES, type ExtractResult,
} from '@builderforce/document-contract';
import { readDocumentRequest, type DocumentsContext } from '../http';

/**
 * POST /extract — the text of the body's pdf / OOXML / ODF document, from the ONE extractor (`readDocument`). A file it
 * cannot read is an ANSWER (`unreadable` / `no-text`), not an error; only a transient failure is one.
 */
export async function handleExtract(c: DocumentsContext): Promise<Response> {
  const { request, bytes } = await readDocumentRequest(c, ExtractRequestSchema, MAX_DOCUMENT_UPLOAD_BYTES + 64 * 1024);
  if (bytes.length > MAX_DOCUMENT_UPLOAD_BYTES) throw new DocumentError('PAYLOAD_TOO_LARGE', 'This document is too large to read.');

  let result: ExtractResult;
  try {
    const read = await readDocument(bytes, request.mediaType);
    if ('text' in read) result = { status: 'text', text: read.text };
    else if (read.failure === 'no-text') result = { status: 'no-text' };
    else result = { status: 'unreadable', reason: read.reason };
  } catch (error) {
    throw new DocumentError('EXTRACT_FAILED', error instanceof Error ? error.message : 'extraction failed', undefined, { cause: error });
  }
  const zipEntries = zipEntryNames(bytes);
  return c.json(zipEntries ? { ...result, zipEntries } : result);
}
