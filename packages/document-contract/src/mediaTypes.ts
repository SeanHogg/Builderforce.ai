/** Media types the documents service names, and the pure predicate for the one operation that gates on them. */

export const PDF_MEDIA_TYPE = 'application/pdf';
export const DOCX_MEDIA_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Mime types whose bytes are text and can carry a banner directly. */
export const WATERMARK_TEXT_LIKE = /^(text\/|application\/json|application\/xml|application\/x-yaml)/i;
export const WATERMARK_PDF_LIKE = /^application\/pdf/i;

/** Whether this mime is one the stamp can be applied to at all. Exported so a caller can tell a user WHICH documents in a
 *  room are unstampable before they share it, rather than at the moment somebody tries to open one. */
export function canWatermark(mime: string | null): boolean {
  const value = mime ?? '';
  return WATERMARK_TEXT_LIKE.test(value) || WATERMARK_PDF_LIKE.test(value);
}
