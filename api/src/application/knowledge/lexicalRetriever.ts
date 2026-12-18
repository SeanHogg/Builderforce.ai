/**
 * The API's ONE lexical retrieval seam: rank a bounded, already-loaded corpus against a
 * query and return cited passages (id, text, score) in relevance order.
 *
 * Every application-side BM25 recall goes through here (agent knowledge recall, SOP
 * recall, memory recall's lexical relevance), so the ranking primitive is imported once —
 * `bm25Search` from `@seanhogg/builderforce-memory/retrieval`, the same primitive the package's
 * `MemoryVectorStore.keywordSearch` (the lexical arm of `EnterpriseRetriever`) runs — with
 * ONE tokenizer, the package's recall `contentTokens` (stopwords dropped, plurals folded,
 * Unicode words, CJK bigrams), so a question's function words never make a passage relevant.
 *
 * Why not `EnterpriseRetriever` itself: these callers rank a small corpus fetched by a
 * tenant-scoped SQL read (one agent's chunks; ≤200 published SOPs). The API has no
 * embedder, so the retriever would always run keyword-only, where it passes the store's
 * BM25 order through unchanged — same ranking, plus a per-request store build and an
 * async hop that the synchronous, prompt-cache-stable `selectRecallContext` cannot take.
 * When a dense arm or a persistent store arrives, this module is where the retriever
 * goes in, and the callers do not change.
 *
 * Scope: a caller either passes the {@link RetrievalScope} its documents must belong to
 * (each doc carries its own `tenantId`, stamped from the row), and anything
 * outside it is dropped before ranking — fail closed, a doc with no `tenantId` never
 * matches — or declares `'prescoped'`, naming the SQL read that already enforced it.
 * There is no default: leaving scope out is a type error, not a silent unscoped rank.
 */
import { bm25Search, contentTokens } from '@seanhogg/builderforce-memory/retrieval';

/** The boundary a recalled passage must sit inside. */
export interface RetrievalScope {
  /** Hard tenant boundary. */
  tenantId: number;
}

export interface LexicalDoc {
  id: string;
  text: string;
  /** Owning tenant, stamped from the row. Required for a doc to pass a scoped retrieve. */
  tenantId?: number;
}

/** A ranked, citable hit. */
export interface CitedPassage {
  id: string;
  text: string;
  /** Okapi BM25 score (> 0; unbounded). */
  score: number;
}

export interface LexicalRetrieveOptions {
  topK: number;
  /** The caller's scope, or `'prescoped'` when the corpus came from a scoped SQL read. */
  scope: RetrievalScope | 'prescoped';
}

/** Pure: whether `doc` sits inside `scope` (fail closed on a missing tenant). */
export function inScope(doc: LexicalDoc, scope: RetrievalScope): boolean {
  return doc.tenantId !== undefined && doc.tenantId === scope.tenantId;
}

/**
 * Pure: the top-`topK` passages of `docs` for `query`, most relevant first. Returns []
 * for an empty query, an empty (or fully out-of-scope) corpus, or no content-term overlap
 * (a query whose only overlap is stopwords matches nothing).
 */
export function retrieveLexical(
  query: string,
  docs: readonly LexicalDoc[],
  opts: LexicalRetrieveOptions,
): CitedPassage[] {
  const topK = Math.max(0, Math.floor(opts.topK));
  if (!query.trim() || docs.length === 0 || topK === 0) return [];
  const { scope } = opts;
  const visible = scope === 'prescoped' ? docs : docs.filter((d) => inScope(d, scope));
  if (visible.length === 0) return [];
  const byId = new Map(visible.map((d) => [d.id, d]));
  const passages: CitedPassage[] = [];
  for (const hit of bm25Search(query, visible.map((d) => ({ id: d.id, text: d.text })), { tokenize: contentTokens })) {
    const doc = byId.get(hit.id);
    if (!doc) continue;
    passages.push({ id: doc.id, text: doc.text, score: hit.score });
    if (passages.length === topK) break;
  }
  return passages;
}
