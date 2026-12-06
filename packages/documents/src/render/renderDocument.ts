/**
 * renderDocument — one {@link RenderRequest} to the bytes of the document it describes.
 *
 * The single dispatch the documents Worker's `/render` route calls: each format goes to the writer that owns it. Limits are
 * the route's to enforce (`enforceRenderLimits`); this only refuses a request it cannot satisfy at all.
 */

import { DocumentError, type RenderRequest } from '@builderforce/document-contract';
import { markdownToDocx } from './docxWriter';
import { markdownIntoDocxSource } from './docxSourceWriter';
import { deckSpecToPptx } from './deckSpecRenderer';
import { markdownToPdf, renderPdf } from './pdfWriter';
import { markdownToPptx } from './slidesRenderer';
import { sheetsToXlsx } from './xlsxWriter';

/**
 * @param sourceBytes the .docx a document was imported from, when `request.useSource` is set.
 * @throws DocxSourceUnusableError when `useSource` names a package the writer cannot open (the caller regenerates).
 */
export async function renderDocument(request: RenderRequest, sourceBytes?: Uint8Array): Promise<Uint8Array> {
  switch (request.format) {
    case 'docx': {
      if (request.useSource) {
        if (!sourceBytes || sourceBytes.length === 0) throw new DocumentError('INVALID_REQUEST', 'useSource requires the source .docx bytes.');
        return markdownIntoDocxSource(sourceBytes, request.content.markdown, request.title);
      }
      return markdownToDocx(request.content.markdown, request.title, request.theme);
    }
    case 'pdf': {
      const extra = {
        ...(request.subtitle ? { subtitle: request.subtitle } : {}),
        ...(request.footer ? { footer: request.footer } : {}),
        ...(request.badge ? { badge: request.badge } : {}),
      };
      if ('blocks' in request.content) {
        return renderPdf({ blocks: request.content.blocks, ...(request.title ? { title: request.title } : {}), ...(request.theme ? { theme: request.theme } : {}), ...extra });
      }
      return markdownToPdf(request.content.markdown, request.title, request.theme, extra);
    }
    case 'pptx': {
      if ('slides' in request.content) return deckSpecToPptx(request.content.slides);
      return markdownToPptx(request.content.markdown, request.title);
    }
    case 'xlsx':
      return sheetsToXlsx(request.content.sheets);
  }
}
