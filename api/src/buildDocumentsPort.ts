/**
 * Composition-root factory for the documents port (the pattern of `buildRuntimeService.ts` and `buildDailyBrief.ts`): the
 * ONE place the service-binding client is constructed. `index.ts` publishes its result on every request; routes read it
 * through `requestDocuments(c)` and the application layer takes a `DocumentsPort` — neither imports the binding client.
 */
import type { Env } from './env';
import type { DocumentsPort } from './application/documents/DocumentsPort';
import { createServiceBindingDocumentsClient } from './infrastructure/documents/serviceBindingDocumentsClient';

export function buildDocumentsPort(env: Env): DocumentsPort {
  return createServiceBindingDocumentsClient(env.DOCUMENTS);
}
