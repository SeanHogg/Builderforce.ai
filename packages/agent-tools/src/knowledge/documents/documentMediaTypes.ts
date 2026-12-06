/**
 * knowledge/documents/documentMediaTypes.ts — the media types document extraction can read, and the predicate over them.
 *
 * Pure: no pdf.js, no zip reader. The documents pack (which is in the knowledge barrel every Worker imports) needs
 * only this list, so it lives apart from `documentText.ts`, whose lazy pdf.js load a bundler still follows.
 * `application/pdf` and the docx type are owned by `@builderforce/document-contract` (the documents service names
 * them too); the rest are extraction-only and defined here.
 */

import { DOCX_MEDIA_TYPE, PDF_MEDIA_TYPE } from '@builderforce/document-contract/mediaTypes';

export { DOCX_MEDIA_TYPE, PDF_MEDIA_TYPE };
export const XLSX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const PPTX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
export const ODT_MEDIA_TYPE = 'application/vnd.oasis.opendocument.text';
export const ODS_MEDIA_TYPE = 'application/vnd.oasis.opendocument.spreadsheet';
export const ODP_MEDIA_TYPE = 'application/vnd.oasis.opendocument.presentation';

/** The ONE list of media types document extraction can read. Legacy msword/ms-excel/ms-powerpoint are NOT here: they stay assets. */
export const EXTRACTABLE_DOCUMENT_MEDIA_TYPES: readonly string[] = [
    PDF_MEDIA_TYPE, DOCX_MEDIA_TYPE, XLSX_MEDIA_TYPE, PPTX_MEDIA_TYPE, ODT_MEDIA_TYPE, ODS_MEDIA_TYPE, ODP_MEDIA_TYPE,
];

export const isExtractableDocumentType = (mediaType: string): boolean =>
    EXTRACTABLE_DOCUMENT_MEDIA_TYPES.includes(mediaType.trim().toLowerCase());
