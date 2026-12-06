/**
 * The block model a document is written from, and the themes that dress it.
 *
 * `MdBlock` is what `parseMarkdownBlocks` produces and what the PDF writer lays out; a caller that builds its document
 * structurally (an invoice, an RFP proposal) sends blocks instead of markdown so nothing is lost to a markdown round trip.
 */

import { z } from 'zod';

const RichAlignSchema = z.enum(['left', 'center', 'right', 'justify']);

export const MdBlockSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('heading'), level: z.union([z.literal(1), z.literal(2), z.literal(3)]), text: z.string(), align: RichAlignSchema.optional() }),
  z.object({ kind: z.literal('paragraph'), text: z.string(), align: RichAlignSchema.optional() }),
  z.object({ kind: z.literal('list'), ordered: z.boolean(), items: z.array(z.string()), align: RichAlignSchema.optional() }),
  z.object({ kind: z.literal('table'), head: z.array(z.string()), rows: z.array(z.array(z.string())) }),
  z.object({ kind: z.literal('code'), lang: z.string(), text: z.string() }),
]);
export type MdBlock = z.infer<typeof MdBlockSchema>;

const FontFamilySchema = z.enum(['sans', 'serif', 'mono']);
const DensitySchema = z.enum(['compact', 'comfortable', 'spacious']);
const HexColorSchema = z.string().regex(/^#?[0-9a-f]{6}$/i);

export const DocxThemeSchema = z.object({
  accent: HexColorSchema.optional(),
  font: FontFamilySchema.optional(),
  density: DensitySchema.optional(),
  columns: z.union([z.literal(1), z.literal(2)]).optional(),
});
export type DocxTheme = z.infer<typeof DocxThemeSchema>;

/** The PDF writer takes the same theme vocabulary as the .docx writer plus a second brand colour. */
export const PdfThemeSchema = z.object({
  accent: HexColorSchema.optional(),
  secondary: HexColorSchema.optional(),
  font: FontFamilySchema.optional(),
  density: DensitySchema.optional(),
});
export type PdfTheme = z.infer<typeof PdfThemeSchema>;
