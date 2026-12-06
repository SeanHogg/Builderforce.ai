/**
 * POST /watermark — stamp a document with who is reading it, and when.
 *
 * The body is the document's bytes; the envelope names its mime and the label. The stamp is applied per response and never
 * stored (see the writer's header), so the service is stateless: bytes in, stamped bytes out.
 */

import { z } from 'zod';

export const WatermarkRequestSchema = z.object({
  /** The document's mime, or null when it has none. */
  mime: z.string().nullable(),
  /** Who the copy is for — drawn across the page. */
  label: z.string().min(1).max(500),
  /** Extra context appended to the label (the room's name). */
  context: z.string().max(500).optional(),
});
export type WatermarkRequest = z.infer<typeof WatermarkRequestSchema>;

export const WATERMARK_OUTCOMES = ['stamped', 'not-applicable'] as const;
export type WatermarkOutcome = (typeof WATERMARK_OUTCOMES)[number];

export interface WatermarkResult {
  bytes: Uint8Array;
  outcome: WatermarkOutcome;
}
