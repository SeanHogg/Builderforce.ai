/**
 * The documents service's caps. ONE owner: the api's pre-checks, the writers and the documents Worker's
 * enforcement all read these, so a ceiling can never be raised in one place and not the others.
 */

import { ASSET_MAX_BYTES } from '@builderforce/asset-limits';

/** Excel's own ceilings are 1,048,576 × 16,384; these are the canvas's, chosen so one object cannot turn into an
 *  unbounded render inside a Worker. */
export const MAX_XLSX_ROWS = 50_000;
export const MAX_XLSX_COLUMNS = 256;
/** Excel's own ceiling on sheets is memory-bound; this one keeps a single export from turning into an unbounded render. */
export const MAX_XLSX_SHEETS = 16;

/** Cap the markdown so one chat message can't turn into an unbounded render. */
export const MAX_MARKDOWN_CHARS = 200_000;

/** The most slides one deck request may carry. */
export const MAX_DECK_SLIDES = 200;

/** The largest document the service will watermark or extract: the platform's upload ceiling, not a second number. */
export const MAX_DOCUMENT_UPLOAD_BYTES = ASSET_MAX_BYTES;

/** Ceiling on a source container the .docx writer will open. Above this the export regenerates rather than pulling an
 *  unbounded object into Worker memory. */
export const MAX_DOCX_SOURCE_BYTES = 20 * 1024 * 1024;

/** The largest request body the service accepts, whichever operation it carries. */
export const MAX_REQUEST_BODY_BYTES = Math.max(MAX_DOCUMENT_UPLOAD_BYTES, MAX_DOCX_SOURCE_BYTES) + MAX_MARKDOWN_CHARS * 4;
