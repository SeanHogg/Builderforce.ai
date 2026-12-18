/**
 * Query relevance for governed recall (MEM-G001) — pure and deterministic, no LLM.
 *
 * Two signals over the candidate pool the arms returned:
 *   • {@link lexicalRelevance}: Okapi BM25 of each candidate against the query's content
 *     terms — through the API's one lexical seam, `retrieveLexical`, so the tokenizer is the
 *     same one agent-knowledge and SOP recall use — normalised to [0, 1] by the best score in
 *     the pool. It replaces "a lexical hit is worth its importance": the arm's ILIKE says a
 *     row mentions SOME term, BM25 says how well it matches.
 *   • {@link termMatches}: how many of the query's distinct content terms the candidate
 *     mentions. With {@link RECALL_RELEVANCE_FLOORS} it decides whether a candidate is
 *     relevant AT ALL — so a question nothing answers returns nothing, not the top n.
 */
import { contentTokens } from '@seanhogg/builderforce-memory/retrieval';
import { queryTerms } from '../../domain/shared/queryTerms';
import { retrieveLexical } from '../knowledge/lexicalRetriever';

/**
 * The relevance floor. A candidate is recalled only when `vectorScore >= vector` OR it
 * mentions at least {@link requiredTermMatches} of the query's distinct content terms:
 * `ceil(coverage × terms)`, capped at `maxRequiredTerms` so a long question is not held to
 * mentioning half of a dozen words. An empty recall is a valid answer.
 *
 * Coverage was tuned on the MEM-01 recall eval (`recallEval/`, fixture v1, k = 5). Swept over
 * {0, 0.25, 0.34, 0.4, 0.5, 0.6, 0.67, 0.75}: 0.5 took lexical nDCG@5 0.0459 → 0.8579 and
 * no-answer accuracy 0 → 0.75. Coverage 0 (no floor) scores nDCG ≈ 0.89–0.93 but no-answer 0;
 * 0.6 lifts no-answer to 0.875 but drops nDCG to 0.68 (answers that share only half the
 * question's words are lost).
 *
 * The vector floor is DELIBERATELY CONSERVATIVE (0.3) pending a production measurement. The
 * eval's sweep (0.2 / 0.3 / 0.4 / 0.5 / off) ran on its bag-of-words stand-in embedder, where
 * only near-verbatim text reaches 0.5. Production scores are 1 − cosine distance on the real
 * embedder, where a paraphrase that shares no words with the question can sit well below
 * that; 0.5 would drop exactly the hits the semantic arm exists for. Re-measure it on the
 * production embedder and raise it if unrelated vector hits get through.
 */
export const RECALL_RELEVANCE_FLOORS = {
  vector: 0.3,
  coverage: 0.5,
  maxRequiredTerms: 3,
} as const;

export interface RelevanceFloors {
  vector: number;
  coverage: number;
  maxRequiredTerms: number;
}

export interface RelevanceDoc {
  id: string;
  text: string;
}

/**
 * BM25 of each doc against the query's content terms, divided by the pool's best score,
 * so the best match is 1 and a doc sharing no content term is 0 (absent from the map).
 */
export function lexicalRelevance(query: string, docs: readonly RelevanceDoc[]): Map<string, number> {
  const terms = queryTerms(query);
  if (terms.length === 0 || docs.length === 0) return new Map();
  const hits = retrieveLexical(terms.join(' '), docs, { topK: docs.length, scope: 'prescoped' });
  const best = hits.reduce((max, hit) => Math.max(max, hit.score), 0);
  if (best <= 0) return new Map();
  return new Map(hits.map((hit) => [hit.id, hit.score / best]));
}

/** Query terms this short match whole words only — as a substring, "id" or "db" would match inside unrelated words. */
const MIN_SUBSTRING_TERM = 3;

/**
 * How many of the query's distinct content terms `text` mentions. The text is NFKC-normalised
 * and lowercased. A term of three or more characters counts when it is a substring — the
 * same test as the lexical arm's `ILIKE '%term%'`, so "deploy" covers "deploys". A shorter
 * term ("id", "3", a CJK bigram) counts only as a whole term of the text's own
 * `contentTokens`. `total` is 0 when the query has no content terms.
 */
export function termMatches(query: string, text: string): { matched: number; total: number } {
  const terms = queryTerms(query);
  if (terms.length === 0) return { matched: 0, total: 0 };
  const haystack = text.normalize('NFKC').toLowerCase();
  let words: Set<string> | undefined;
  const mentions = (term: string): boolean => {
    if ([...term].length >= MIN_SUBSTRING_TERM) return haystack.includes(term);
    words ??= new Set(contentTokens(haystack));
    return words.has(term);
  };
  return { matched: terms.filter(mentions).length, total: terms.length };
}

/** The term matches a candidate needs: `ceil(coverage × total)`, at most `maxRequiredTerms`. 0 terms → unreachable. */
export function requiredTermMatches(total: number, floors: RelevanceFloors = RECALL_RELEVANCE_FLOORS): number {
  if (total <= 0) return Number.POSITIVE_INFINITY;
  return Math.min(Math.ceil(floors.coverage * total), floors.maxRequiredTerms);
}

/** What the ranker needs to judge relevance: the query and the text a candidate is judged on. */
export interface RecallRelevanceInput<T> {
  query: string;
  textOf: (row: T) => string;
}

/** The relevance verdicts for one candidate pool (both arms, keyed by row id). */
export interface RecallRelevanceJudge<T> {
  /** Normalised BM25 in [0, 1]; the multiplier on a lexical hit's weight. */
  lexical(row: T): number;
  /** Whether the row clears the floor (its vector score, or its term matches). */
  clears(row: T): boolean;
}

/** Score the whole pool once, so BM25's IDF and the normalisation see every candidate. */
export function judgeRecallRelevance<T extends { id: string; vectorScore: number }>(
  pool: readonly T[],
  input: RecallRelevanceInput<T>,
): RecallRelevanceJudge<T> {
  const texts = new Map<string, string>();
  for (const row of pool) if (!texts.has(row.id)) texts.set(row.id, input.textOf(row));
  const relevance = lexicalRelevance(input.query, [...texts].map(([id, text]) => ({ id, text })));
  return {
    lexical: (row) => relevance.get(row.id) ?? 0,
    clears: (row) => clearsRelevanceFloor({
      vectorScore: row.vectorScore,
      ...termMatches(input.query, texts.get(row.id) ?? input.textOf(row)),
    }),
  };
}

/** Whether a candidate clears {@link RECALL_RELEVANCE_FLOORS}. */
export function clearsRelevanceFloor(
  candidate: { vectorScore: number; matched: number; total: number },
  floors: RelevanceFloors = RECALL_RELEVANCE_FLOORS,
): boolean {
  return candidate.vectorScore >= floors.vector || candidate.matched >= requiredTermMatches(candidate.total, floors);
}
