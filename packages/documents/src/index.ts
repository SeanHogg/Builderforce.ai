/**
 * `@builderforce/documents` — the ONE owner of document code (docs/specs/documents-service.md): rendering, watermarking and
 * extraction. Consumed only by the documents Worker; the api reaches it through `DocumentsPort` over a service binding.
 */
export * from './render/renderDocument';
export * from './render/deckSpecRenderer';
export * from './render/docxWriter';
export * from './render/docxSourceWriter';
export * from './render/pdfWriter';
export * from './render/slidesRenderer';
export * from './render/xlsxWriter';
export * from './watermark/documentWatermark';
export * from './extract';
