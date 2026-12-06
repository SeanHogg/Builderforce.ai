/**
 * The documents service's error vocabulary.
 *
 * A failure crosses the service binding as `{ code, message }` with a 4xx status. `code` is the machine-readable name;
 * the api's client maps it back to the domain error class its callers already catch (`WatermarkError`,
 * `DocxSourceUnusableError`), so a caller's `catch` is the same on either side of the wire.
 *
 * The classes here are what the documents Worker's own code throws — the writers raise them, the route turns one into a
 * `{ code, message }` body — and they carry no api dependency (`StatusError` lives in the api).
 */

import { z } from 'zod';

export const DOCUMENT_ERROR_STATUS = {
  /** The request did not match its schema. */
  INVALID_REQUEST: 400,
  /** The request body is over the service's ceiling. */
  PAYLOAD_TOO_LARGE: 413,
  /** `markdown` is over {@link MAX_MARKDOWN_CHARS}. */
  MARKDOWN_TOO_LARGE: 413,
  /** A sheet has more rows than {@link MAX_XLSX_ROWS}. */
  TOO_MANY_ROWS: 413,
  /** The slides could not be rendered. */
  RENDER_FAILED: 400,
  /** The source .docx has no usable body part, or is not a zip at all. */
  DOCX_SOURCE_UNUSABLE: 422,
  /** The document cannot carry a watermark (corrupt, or encrypted with an owner password). */
  WATERMARK_UNREADABLE: 422,
  /** The document is over the watermark upload ceiling. */
  WATERMARK_TOO_LARGE: 413,
  /** The extractor failed on a transient error (not an answer about the file). */
  EXTRACT_FAILED: 500,
} as const;

export type DocumentErrorCode = keyof typeof DOCUMENT_ERROR_STATUS;

export const DOCUMENT_ERROR_CODES = Object.keys(DOCUMENT_ERROR_STATUS) as DocumentErrorCode[];

export const DocumentErrorBodySchema = z.object({
  code: z.enum(DOCUMENT_ERROR_CODES as [DocumentErrorCode, ...DocumentErrorCode[]]),
  message: z.string(),
});
export type DocumentErrorBody = z.infer<typeof DocumentErrorBodySchema>;

/** Base of everything the documents service raises on purpose. */
export class DocumentError extends Error {
  constructor(
    readonly code: DocumentErrorCode,
    message: string,
    readonly status: number = DOCUMENT_ERROR_STATUS[code],
    options?: { cause?: unknown },
  ) {
    super(message);
    this.name = 'DocumentError';
    if (options && 'cause' in options) this.cause = options.cause;
  }
}

/** A document that cannot carry the stamp must not be handed over as though it did. */
export class WatermarkError extends DocumentError {
  constructor(message: string, status: number = DOCUMENT_ERROR_STATUS.WATERMARK_UNREADABLE, options?: { cause?: unknown }) {
    super('WATERMARK_UNREADABLE', message, status, options);
    this.name = 'WatermarkError';
  }
}

/** A source package the writer cannot use — no body part, or not a zip at all. Typed so a route can fall back to a
 *  regenerated document rather than failing a download the person is entitled to either way. */
export class DocxSourceUnusableError extends DocumentError {
  constructor(message = 'The source document could not be opened.') {
    super('DOCX_SOURCE_UNUSABLE', message);
    this.name = 'DocxSourceUnusableError';
  }
}

/** The `{ code, message }` body a failure travels as. An error that is not a {@link DocumentError} is not ours to name. */
export function toErrorBody(error: DocumentError): DocumentErrorBody {
  return { code: error.code, message: error.message };
}
