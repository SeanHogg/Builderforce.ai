/**
 * GenerativeRenderer — render a Builderforce-branded .pptx from {@link DeckData}.
 *
 * The layout is designed in `generativeDeckSpec.ts` (pure data: slides, elements, native chart series); drawing it is the
 * documents service's job, reached through the {@link DocumentsPort}. Two layouts keyed by archetype:
 *   - 'board'         → the 6-content-slide R&D board deck.
 *   - 'cfo_devfinops' → a finance-lens deck (spend by category, AI program, ROI).
 *
 * Native charts are chart elements, so the chart caches AND the embedded workbook are written by the service — no in-place
 * xlsx surgery (which is what the UPLOADED-template path has to do instead; see {@link ../chartRewriter}).
 */

import type { DocumentsPort } from '../../documents/DocumentsPort';
import type { DeckData, DeckArchetype } from '../types';
import { buildGenerativeDeckSpec } from './generativeDeckSpec';

/** Render the deck and return the .pptx bytes. */
export async function renderGenerativeDeck(data: DeckData, archetype: DeckArchetype, documents: DocumentsPort): Promise<Uint8Array> {
  return documents.render({ format: 'pptx', content: { slides: buildGenerativeDeckSpec(data, archetype) } });
}
