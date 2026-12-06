/**
 * builderforce-documents — the documents Worker (docs/specs/documents-service.md).
 *
 *   POST /render      content → the bytes of a .docx / .pdf / .xlsx / .pptx
 *   POST /watermark   a document's bytes + a label → the stamped bytes
 *   POST /extract     a document's bytes → its text
 *   GET  /health
 *
 * Reached only through the API's `DOCUMENTS` service binding. A failure is `{ code, message }` with a 4xx status (see
 * `@builderforce/document-contract`'s error codes), which the API's client turns back into the same domain error class.
 */

import { Hono } from 'hono';
import { DocumentError, toErrorBody } from '@builderforce/document-contract';
import type { Env } from './env';
import { handleExtract } from './routes/extract';
import { handleRender } from './routes/render';
import { handleWatermark } from './routes/watermark';

export function createDocumentsApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();

  app.get('/health', (c) => c.json({ status: 'ok', service: 'documents', commit: c.env?.GIT_SHA ?? null }));
  app.post('/render', handleRender);
  app.post('/watermark', handleWatermark);
  app.post('/extract', handleExtract);

  app.onError((error, c) => {
    if (error instanceof DocumentError) return c.json(toErrorBody(error), error.status as 400 | 413 | 422 | 500);
    // Not ours to name: a diagnostic stays in the logs, the caller gets a generic 500.
    console.error('documents: unhandled error', error);
    return c.json({ code: 'RENDER_FAILED', message: 'The documents service failed.' }, 500);
  });

  return app;
}

const app = createDocumentsApp();
export default app;
