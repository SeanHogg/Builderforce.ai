/**
 * POST /extract — the text of a pdf / OOXML / ODF document.
 *
 * The body is the document's bytes; the envelope names the media type. The answer mirrors what the one extractor
 * (`readDocument`, in `@builderforce/agent-tools/documents`) says, so a caller can tell "no text layer" from "unreadable".
 */

import { z } from 'zod';

export const ExtractRequestSchema = z.object({
  mediaType: z.string().min(1).max(200),
});
export type ExtractRequest = z.infer<typeof ExtractRequestSchema>;

export const ExtractResultSchema = z.object({
  /** `text`: the document's text. `no-text`: it opened but holds none. `unreadable`: malformed, over the caps, or not extractable. */
  status: z.enum(['text', 'no-text', 'unreadable']),
  text: z.string().optional(),
  reason: z.string().optional(),
  /** The entry names when the bytes are a zip container, absent when they are not one — how a caller tells a .docx from an .xlsx. */
  zipEntries: z.array(z.string()).optional(),
});
export type ExtractResult = z.infer<typeof ExtractResultSchema>;
