/**
 * The head model the coordinator embeds recall queries with.
 *
 * Cached per isolate, keyed by the immutable version ref (a new merge writes a new ref, so
 * this can't serve stale weights). Module-scoped so it survives across recall requests on
 * the same isolate; a merge hands the freshly-merged model straight in
 * ({@link rememberEmbeddingModel}) so the next recall does not re-read R2.
 */
import { EvermindModelPackage, BPETokenizer, type EvermindLM } from '@seanhogg/builderforce-memory-engine';
import { getProjectEvermindHead } from '../../application/llm/projectEvermind';
import type { CoordMeta, CoordinatorHost } from './evermindCoordinatorState';

export interface RecallEmbeddingHead {
  ref: string;
  version: number;
  lm: EvermindLM;
  tok: BPETokenizer;
}

let embedModelCache: RecallEmbeddingHead | null = null;

/** Cache a model the merge just produced (its ref is the new version, so a later merge supersedes it). */
export function rememberEmbeddingModel(head: RecallEmbeddingHead): void {
  embedModelCache = head;
}

/**
 * Load the head model + tokenizer for embedding, cached per isolate keyed by the
 * immutable version ref (so repeated recalls between merges never re-read R2).
 * Returns null when unseeded, storage is absent, or the head isn't an `evermind-lm`.
 */
export async function loadEmbeddingModel(host: CoordinatorHost, meta: CoordMeta): Promise<RecallEmbeddingHead | null> {
  const head = await getProjectEvermindHead(host.env, host.db, meta.tenantId, meta.projectId);
  if (head.version === 0 || !head.ref) return null;
  if (embedModelCache?.ref === head.ref) return embedModelCache;
  const store = host.env.UPLOADS;
  if (!store) return null;
  const [baseObj, tokObj] = await Promise.all([store.get(`${head.ref}/model.evermind`), store.get(`${head.ref}/tokenizer.json`)]);
  if (!baseObj || !tokObj) return null;
  const pkg = EvermindModelPackage.fromBlob(await baseObj.arrayBuffer());
  if (pkg.manifest.modelType !== 'evermind-lm') return null;
  const tokenizer = JSON.parse(await tokObj.text()) as { vocab: Record<string, number>; merges: string[] };
  const tok = new BPETokenizer();
  tok.loadFromObjects(tokenizer.vocab, tokenizer.merges);
  const model = { ref: head.ref, version: head.version, lm: pkg.loadLM(), tok };
  embedModelCache = model;
  return model;
}
