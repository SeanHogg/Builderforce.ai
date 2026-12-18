/**
 * The browser half of the portable-pack seam (PRD 40, "The seam: pack registry → retrieval
 * port"): the platform's pack registry and retrieval port (`platformPacks.ts` in
 * `@builderforce/agent-tools/knowledge-index`) over THE knowledge client. An uploaded pack is a
 * knowledge root of the project (`pack:` host segment), so the registry is the project's scopes of
 * `kind === 'pack'` and the port is `packRetrievalPort` over `searchRecall`. The browser keeps only
 * its names for them; the IDE-to-browser acceptance test (MEM-13) drives the same functions.
 */

import type { KnowledgeClient } from '@builderforce/knowledge-client';

/** The slice of the knowledge client the pack seam reads. */
export type PackClient = Pick<KnowledgeClient, 'scopes' | 'search' | 'graph'>;

export {
  platformPackRegistry as browserPackRegistry,
  platformPackRetrieval as browserPackRetrieval,
  selectedPackRegistry,
} from '@builderforce/agent-tools/knowledge-index';
