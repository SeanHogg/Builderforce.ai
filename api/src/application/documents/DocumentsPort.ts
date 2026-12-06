/**
 * DocumentsPort — everything the api does to a document, behind one seam.
 *
 * The api bundles none of the document libraries (unpdf, pdf-lib, pptxgenjs, jszip): rendering, watermarking and text
 * extraction run in the documents Worker (docs/specs/documents-service.md) and every caller goes through this port.
 * `infrastructure/documents/serviceBindingDocumentsClient.ts` implements it over `env.DOCUMENTS`.
 *
 * Failures are the contract's errors (`@builderforce/document-contract`: `WatermarkError`, `DocxSourceUnusableError`, `DocumentError`; the api's responder answers their `status` and `code`),
 * or `ServiceUnavailableError` when the service itself cannot be reached.
 */

import type { ExtractRequest, ExtractResult, RenderRequest, WatermarkRequest, WatermarkResult } from '@builderforce/document-contract';

export interface DocumentsPort {
  /**
   * Write a document. `source` is the .docx a document was imported from, passed only with a `docx` request whose
   * `useSource` is set (the writer edits it instead of regenerating).
   * @throws DocxSourceUnusableError when that source cannot be opened.
   */
  render(request: RenderRequest, source?: Uint8Array): Promise<Uint8Array>;

  /**
   * Stamp a document's bytes with who is reading it. `outcome: 'not-applicable'` means the mime cannot carry a stamp
   * (the bytes come back untouched); a document that CAN but cannot be stamped is refused.
   * @throws WatermarkError for a PDF that is corrupt or encrypted.
   */
  watermark(bytes: Uint8Array, request: WatermarkRequest): Promise<WatermarkResult>;

  /** The text of a pdf / OOXML / ODF document. A file it cannot read is an answer (`unreadable`, `no-text`), not an error. */
  extract(bytes: Uint8Array, request: ExtractRequest): Promise<ExtractResult>;
}
