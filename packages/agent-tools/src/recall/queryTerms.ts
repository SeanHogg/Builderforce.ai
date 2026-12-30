/**
 * The significant words of a search query — each becomes one ILIKE matcher.
 *
 * The distinct `contentTokens` of the query (memory's ONE recall tokenizer: Unicode
 * words, `RECALL_STOPWORDS` and one-character noise dropped, plurals folded, Chinese and
 * Japanese as character bigrams), capped so a pasted paragraph cannot fan out into dozens
 * of LIKE clauses. Memory recall, project facts and the coordination blackboard all filter
 * this way, so "which words does a lexical recall match on" has one answer.
 *
 * Stopwords matter (MEM-G001): with "what", "is", "the" kept, `content ILIKE '%the%'`
 * matched nearly every row, so recall returned unrelated facts for any question.
 */
import { contentTokens } from '@seanhogg/builderforce-memory/retrieval';

export const MAX_QUERY_TERMS = 12;

/** The distinct content words of a query, capped at {@link MAX_QUERY_TERMS}. */
export function queryTerms(query: string): string[] {
  return [...new Set(contentTokens(query))].slice(0, MAX_QUERY_TERMS);
}
