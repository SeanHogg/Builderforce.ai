/**
 * A slide deck as DATA.
 *
 * The api's deck renderers (the board deck, the RFP proposal) decide what goes on a slide — layout, copy, which numbers —
 * and used to draw it with pptxgenjs directly. Drawing is the documents service's job now, so they describe each slide as
 * elements and the service draws them. `options` is pptxgenjs's own option bag, passed through untouched: the geometry,
 * fonts and colours stay the caller's design decisions.
 */

import { z } from 'zod';
import { MAX_DECK_SLIDES } from './limits';

const OptionsSchema = z.record(z.string(), z.unknown());

const TextRunSchema = z.object({ text: z.string(), options: OptionsSchema.optional() });
const TableCellSchema = z.object({ text: z.string(), options: OptionsSchema.optional() });
const ChartSeriesSchema = z.object({ name: z.string(), labels: z.array(z.string()), values: z.array(z.number()) });

export const SlideElementSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), content: z.union([z.string(), z.array(TextRunSchema)]), options: OptionsSchema }),
  z.object({ type: z.literal('shape'), shape: z.enum(['line', 'roundRect']), options: OptionsSchema }),
  z.object({ type: z.literal('table'), rows: z.array(z.array(TableCellSchema)), options: OptionsSchema }),
  z.object({ type: z.literal('chart'), chartType: z.enum(['bar', 'line']), data: z.array(ChartSeriesSchema), options: OptionsSchema }),
]);
export type SlideElement = z.infer<typeof SlideElementSchema>;

export const SlideSpecSchema = z.object({
  /** 6-digit hex without `#`, as pptxgenjs wants it. */
  background: z.string().optional(),
  elements: z.array(SlideElementSchema),
  notes: z.string().optional(),
});
export type SlideSpec = z.infer<typeof SlideSpecSchema>;

export const DeckSpecSchema = z.object({
  layout: z.enum(['LAYOUT_16x9', 'LAYOUT_4x3']).optional(),
  author: z.string().optional(),
  company: z.string().optional(),
  slides: z.array(SlideSpecSchema).max(MAX_DECK_SLIDES),
});
export type DeckSpec = z.infer<typeof DeckSpecSchema>;
