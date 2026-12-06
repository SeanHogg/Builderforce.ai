/**
 * Composition-root factory for the documents port (the pattern of `buildRuntimeService.ts` and `buildDailyBrief.ts`): the
 * ONE place the service-binding client is constructed. `index.ts` publishes its result on every request; routes read it
 * through `requestDocuments(c)` and the application layer takes a `DocumentsPort` — neither imports the binding client.
 */
import type { MiddlewareHandler } from 'hono';
import type { Env, HonoEnv } from './env';
import type { DocumentsPort } from './application/documents/DocumentsPort';
import { createServiceBindingDocumentsClient } from './infrastructure/documents/serviceBindingDocumentsClient';

export function buildDocumentsPort(env: Env): DocumentsPort {
  return createServiceBindingDocumentsClient(env.DOCUMENTS);
}

/** Publishes the port for every request, so a route reads it through `requestDocuments(c)` and never names the binding client. */
export const documentsPortMiddleware: MiddlewareHandler<HonoEnv> = (c, next) => {
  c.set('documents', buildDocumentsPort(c.env));
  return next();
};
