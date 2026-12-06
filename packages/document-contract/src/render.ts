/**
 * POST /render — one document, written from content.
 *
 * `content` is the bulk of the request and travels in the body (see transport.ts); everything else is the small envelope.
 * Each format takes the content it can honestly be written from:
 *   docx  markdown                     (+ the source .docx's bytes when `useSource`, which are edited rather than regenerated)
 *   pdf   markdown | blocks            (blocks keep a structurally-built document, an invoice, out of a markdown round trip)
 *   pptx  markdown | slides            (slides = a {@link DeckSpec} the caller designed)
 *   xlsx  sheets                       (one worksheet per table)
 */

import { z } from 'zod';
import { DocxThemeSchema, MdBlockSchema, PdfThemeSchema } from './blocks';
import { DeckSpecSchema } from './deck';
import { MAX_MARKDOWN_CHARS, MAX_XLSX_ROWS } from './limits';
import { DocumentError } from './errors';

export const XlsxCellSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type XlsxCell = z.infer<typeof XlsxCellSchema>;

/** One worksheet: a header and positional rows. */
export const SheetSpecSchema = z.object({
  title: z.string().optional(),
  columns: z.array(z.string()),
  rows: z.array(z.array(XlsxCellSchema)),
});
export type SheetSpec = z.infer<typeof SheetSpecSchema>;

const MarkdownContentSchema = z.object({ markdown: z.string() });

export const RenderRequestSchema = z.discriminatedUnion('format', [
  z.object({
    format: z.literal('docx'),
    title: z.string().optional(),
    theme: DocxThemeSchema.optional(),
    /** The request's bytes are the .docx the document was imported from: edit it rather than regenerate. */
    useSource: z.boolean().optional(),
    content: MarkdownContentSchema,
  }),
  z.object({
    format: z.literal('pdf'),
    title: z.string().optional(),
    subtitle: z.string().optional(),
    footer: z.string().optional(),
    /** A headline figure shown on the right of the cover band (e.g. a quoted price). */
    badge: z.object({ label: z.string(), value: z.string() }).optional(),
    theme: PdfThemeSchema.optional(),
    content: z.union([MarkdownContentSchema, z.object({ blocks: z.array(MdBlockSchema) })]),
  }),
  z.object({
    format: z.literal('pptx'),
    title: z.string().optional(),
    content: z.union([MarkdownContentSchema, z.object({ slides: DeckSpecSchema })]),
  }),
  z.object({
    format: z.literal('xlsx'),
    content: z.object({ sheets: z.array(SheetSpecSchema) }),
  }),
]);
export type RenderRequest = z.infer<typeof RenderRequestSchema>;
export type RenderFormat = RenderRequest['format'];
export const RENDER_FORMATS = ['docx', 'pdf', 'xlsx', 'pptx'] as const satisfies readonly RenderFormat[];

/**
 * The caps the service enforces on a parsed request. Pure, so the api can run the SAME check before it spends a hop.
 * Columns are not refused: a sheet wider than {@link MAX_XLSX_COLUMNS} is cut to it by the writer, as it always was.
 */
export function enforceRenderLimits(request: RenderRequest): void {
  const content = request.content;
  if ('markdown' in content && content.markdown.length > MAX_MARKDOWN_CHARS) {
    throw new DocumentError('MARKDOWN_TOO_LARGE', 'markdown too large');
  }
  if ('sheets' in content) {
    if (content.sheets.some((sheet) => sheet.rows.length > MAX_XLSX_ROWS)) throw new DocumentError('TOO_MANY_ROWS', 'too many rows');
  }
}

/** The Content-Type each format is answered with. */
export const RENDER_CONTENT_TYPES: Readonly<Record<RenderFormat, string>> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
