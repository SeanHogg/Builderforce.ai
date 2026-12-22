/**
 * `@builderforce/agent-tools/documents` — the narrow entry for document text extraction (pdf, OOXML, ODF), so a
 * Worker can import it without the whole knowledge barrel. It is the ONLY entry that reaches the extractor (pdf.js):
 * the package root and `./knowledge` never do, so a host that does not read documents (the api) never bundles it.
 */
export {
    DOCUMENT_READ_TIMEOUT_MS, documentDoc, DOCX_MEDIA_TYPE, EXTRACTABLE_DOCUMENT_MEDIA_TYPES, extractDocumentText, PDF_MEDIA_TYPE,
    readDocument, withDocumentText, zipEntryNames,
} from './knowledge/documents/index.js';
export { latin1Bytes } from './gzipText.js';
export type { DocumentRead } from './knowledge/documents/index.js';
export { withFsDocumentText } from './knowledge/documents/withFsDocumentText.js';
