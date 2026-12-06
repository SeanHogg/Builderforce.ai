/**
 * deckSpecToPptx — draw a {@link DeckSpec} (a deck described as data) as .pptx bytes.
 *
 * The api's deck renderers (the board deck, the RFP proposal) decide what goes on each slide and send that as elements;
 * this is the one place that turns elements into pptxgenjs calls. `options` is pptxgenjs's own bag, so the geometry, fonts
 * and colours remain the caller's design — nothing here restyles a slide.
 */

import type { DeckSpec, SlideElement } from '@builderforce/document-contract';
import { createPresentation, type Presentation, type PresentationSlide } from './pptxPresentation';

function drawElement(pptx: Presentation, slide: PresentationSlide, element: SlideElement): void {
  switch (element.type) {
    case 'text':
      slide.addText(element.content as never, element.options as never);
      break;
    case 'shape':
      slide.addShape(element.shape as never, element.options as never);
      break;
    case 'table':
      slide.addTable(element.rows as never, element.options as never);
      break;
    case 'chart':
      slide.addChart(element.chartType === 'line' ? pptx.ChartType.line : pptx.ChartType.bar, element.data as never, element.options as never);
      break;
  }
}

/** Render a deck description to .pptx bytes. */
export async function deckSpecToPptx(deck: DeckSpec): Promise<Uint8Array> {
  const pptx = await createPresentation();
  if (deck.layout) pptx.layout = deck.layout;
  if (deck.author) pptx.author = deck.author;
  if (deck.company) pptx.company = deck.company;

  for (const spec of deck.slides) {
    const slide = pptx.addSlide();
    if (spec.background) slide.background = { color: spec.background };
    for (const element of spec.elements) drawElement(pptx, slide, element);
    if (spec.notes) slide.addNotes(spec.notes);
  }

  const out = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  return new Uint8Array(out);
}
