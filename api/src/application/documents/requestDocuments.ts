/**
 * The request's documents port, as the PRESENTATION layer reads it (the seam `requestDb` is for the database handle).
 *
 * `index.ts` publishes the port on every request (`documentsPortMiddleware` in `buildDocumentsPort.ts`), so a route handler never
 * names the service-binding client and a route test publishes a fake the same way. Typed structurally so every route
 * factory's context satisfies it without a cast.
 */

import { ServiceUnavailableError } from '../../domain/shared/errors';
import type { DocumentsPort } from './DocumentsPort';

export interface RequestDocumentsContext {
  get(key: 'documents'): DocumentsPort | undefined;
}

export function requestDocuments(c: RequestDocumentsContext): DocumentsPort {
  const port = c.get('documents');
  if (!port) throw new ServiceUnavailableError('The documents service is not configured.', { code: 'documents_unconfigured' });
  return port;
}
