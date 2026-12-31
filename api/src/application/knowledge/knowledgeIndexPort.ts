/**
 * KnowledgeIndexPort — the ONE cloud vector engine (design: docs/done/2026-11.md, deterministic knowledge index archive,
 * WS4). Every cloud search — the project graph's `GET …/knowledge/search` and the durable
 * run's `semantic_search` over the repository — runs on memory's deterministic knowledge
 * index; the brute-force cosine loop `repoSymbolVectors.ts` used to carry is gone.
 *
 * An index is named by its scope and DIGEST of the document set, so it is immutable:
 *
 *   L1   `getOrSetCached` (in-isolate only — the blob is megabytes, KV is for small values)
 *   R2   knowledge-index/{namespace}/{rootId}/{digest}.bin   (`serialize()` bytes)
 *   miss build from the caller's documents → `upsert` → `compact()` → store in R2
 *
 * The project graph's namespace is `{tenant}/{project}`; the repository's is
 * `repo/{provider}/{host}/{owner}/{repo}` — tenant-free like the repo map itself, safe for
 * the same reason (a caller reaches it only after resolving the commit with its own token).
 */
import {
  createKnowledgeIndex, loadKnowledgeIndex, toCards, type EmbedderPort, type IndexDoc, type IndexHit,
  type IndexParams, type IndexTier, type KnowledgeGraph, type KnowledgeIndex,
} from '@seanhogg/builderforce-memory/knowledge';
import { base64ToBytes, bytesToBase64 } from '../../domain/shared/bytes';
import type { Env } from '../../env';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { DEFAULT_EMBEDDING_VENDOR_CALL_TIMEOUT_MS } from '../llm/embeddingVendors/types';
import { getKnowledgeGraph, type KnowledgeGraphDeps } from './getKnowledgeGraph';

const SOURCE = 'application/knowledge/knowledgeIndexPort.ts';
/** A decoded index stays warm in the isolate this long. */
const INDEX_L1_TTL_MS = 10 * 60_000;
/** Concurrent cold misses share one build. It embeds every card in batches, each with its own
 *  timeout and no overall one: this allows four batches that each run to their limit. */
export const INDEX_BUILD_WAIT_MS = 4 * DEFAULT_EMBEDDING_VENDOR_CALL_TIMEOUT_MS;

export interface KnowledgeIndexScope {
  namespace: string;
  rootId: string;
  /** Digest of the document set (and the embedder fingerprint) the index is built from. */
  digest: string;
}

export interface KnowledgeIndexPort {
  /** The index for `scope`, built from `docs()` on a cold miss. Null when there is nothing to index. */
  load(scope: KnowledgeIndexScope, docs: () => Promise<IndexDoc[]>): Promise<KnowledgeIndex | null>;
}

export function knowledgeIndexObjectKey(scope: KnowledgeIndexScope): string {
  const seg = (s: string) => encodeURIComponent(s);
  return `knowledge-index/${scope.namespace}/${seg(scope.rootId)}/${seg(scope.digest)}.bin`;
}

async function readBlob(bucket: R2Bucket | undefined, key: string): Promise<Uint8Array | null> {
  if (!bucket) return null;
  try {
    const obj = await bucket.get(key);
    return obj ? new Uint8Array(await obj.arrayBuffer()) : null;
  } catch (error) {
    // An unreadable blob is a cold miss: the index is rebuilt and stored again.
    reportCaughtError(error, { source: SOURCE, operation: 'readBlob', level: 'warning', context: { key } });
    return null;
  }
}

/**
 * `params` reach `createKnowledgeIndex` untouched, and no caller sets any today: the
 * engine's defaults govern — in particular `exactBelow` (2026.10.30: below it no graph is
 * built and dense search is an exact int8 scan, which keeps a Worker's compact cheap) and
 * `efConstruction`. Pass one only to change what the engine decides, never to restate it.
 */
export function r2KnowledgeIndexPort(
  env: Pick<Env, 'UPLOADS'>,
  embedder?: EmbedderPort,
  params?: Partial<IndexParams>,
): KnowledgeIndexPort {
  return {
    async load(scope, docs) {
      // Vectors of two fingerprints are never mixed: the embedder is part of the name.
      const tag = embedder ? embedder.fingerprint.replace(/[^\w.-]+/g, '_') : 'lexical';
      const key = knowledgeIndexObjectKey({ ...scope, digest: `${scope.digest}.${tag}` });
      const blob = await getOrSetCached<string | null>(undefined, `kidx:${key}`, async () => {
        const stored = await readBlob(env.UPLOADS, key);
        if (stored) return bytesToBase64(stored);
        const cards = await docs();
        if (cards.length === 0) return null;
        const index = createKnowledgeIndex({ ...(embedder ? { embedder } : {}), ...(params ? { params } : {}) });
        await index.upsert(cards);
        await index.compact();
        const bytes = index.serialize();
        if (env.UPLOADS) {
          await env.UPLOADS.put(key, bytes).catch((error: unknown) => {
            // Still served from L1; a cold isolate rebuilds it.
            reportCaughtError(error, { source: SOURCE, operation: 'writeBlob', level: 'warning', context: { key } });
          });
        }
        return bytesToBase64(bytes);
      }, { l1TtlMs: INDEX_L1_TTL_MS, waitMs: INDEX_BUILD_WAIT_MS });
      return blob ? loadKnowledgeIndex(base64ToBytes(blob), embedder) : null;
    },
  };
}

export interface KnowledgeSearchResult {
  hits: IndexHit[];
  tiers: IndexTier[];
  digest: string;
}

/** A search's result together with the graph it searched — what a caller that must name each hit's node reads. */
export interface KnowledgeGraphSearch {
  result: KnowledgeSearchResult;
  graph: KnowledgeGraph;
  /** The card text of every node, by ref ({@link knowledgeCardTexts}): what each hit was matched on. */
  texts(): Promise<Readonly<Record<string, string>>>;
}

/** The L1 key of one graph digest's ref → card text map: beside its index, named by the same scope. */
export function knowledgeCardTextsKey(scope: KnowledgeIndexScope): string {
  return `ktxt:${knowledgeIndexObjectKey(scope)}`;
}

/**
 * ref → card text for one graph digest, built ONCE from the same cards the index is built
 * from and then served from the cache, so naming a hit's text never re-derives every card
 * (`toCards` hashes each one). In-isolate only, like the index itself: the map is the size of
 * the graph's text, and a digest never changes, so it needs no invalidation.
 */
export function knowledgeCardTexts(
  scope: KnowledgeIndexScope,
  cards: () => Promise<readonly IndexDoc[]> | readonly IndexDoc[],
): Promise<Readonly<Record<string, string>>> {
  return getOrSetCached<Record<string, string>>(undefined, knowledgeCardTextsKey(scope), async () => {
    const texts: Record<string, string> = {};
    for (const card of await cards()) texts[card.id] = card.text;
    return texts;
  }, { l1TtlMs: INDEX_L1_TTL_MS });
}

/**
 * THE knowledge query: one root's cards, indexed per graph digest, searched. The search
 * route reads only the result ({@link searchKnowledge}); `memory_recall`'s knowledge arm
 * (MEM-02) also reads the graph and the card texts, to turn each hit id back into its node,
 * source and text.
 */
export async function searchKnowledgeGraph(
  deps: { graph: KnowledgeGraphDeps; index: KnowledgeIndexPort },
  q: { rootId: string; query: string; k: number },
): Promise<KnowledgeGraphSearch | null> {
  // The widest graph the server builds: search reaches every node it renders and more.
  const graph = await getKnowledgeGraph(deps.graph, { rootId: q.rootId, maxNodes: Number.MAX_SAFE_INTEGER, outline: false });
  if (!graph) return null;
  const scope = { namespace: `${deps.graph.tenantId}/${deps.graph.projectId}`, rootId: q.rootId, digest: graph.scope.digest };
  // One derivation of the cards per call, shared by an index build and a text-map build that both miss.
  let cards: IndexDoc[] | undefined;
  const cardsOf = (): IndexDoc[] => (cards ??= toCards(graph));
  const texts = () => knowledgeCardTexts(scope, cardsOf);
  const index = await deps.index.load(scope, async () => cardsOf());
  if (!index) return { result: { hits: [], tiers: [], digest: graph.scope.digest }, graph, texts };
  return { result: { hits: await index.search(q.query, { k: q.k }), tiers: index.tiers(), digest: index.digest() }, graph, texts };
}

/** Search one root's knowledge (the search route): {@link searchKnowledgeGraph}'s result alone. */
export async function searchKnowledge(
  deps: { graph: KnowledgeGraphDeps; index: KnowledgeIndexPort },
  q: { rootId: string; query: string; k: number },
): Promise<KnowledgeSearchResult | null> {
  return (await searchKnowledgeGraph(deps, q))?.result ?? null;
}
