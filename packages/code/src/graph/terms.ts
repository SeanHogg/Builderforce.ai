/**
 * Query terms for the repo map. The term SPLITTING is not here: `codeTokenize` (memory's
 * knowledge-index tokenizer) is the one code-aware tokenizer, so `resolveMembership`,
 * `resolve_membership` and "resolve membership" meet on the same terms in the map, the
 * knowledge index and the native index alike. This file keeps the two things the map adds:
 * the identifier scan the graph extractor reads references with, and the stopword-free
 * query a keyword search is asked.
 */

import { codeTokenize } from '@seanhogg/builderforce-memory/retrieval';

const IDENT_SPLIT = /[^A-Za-z0-9_]+/;

/** Identifier-shaped words (`[A-Za-z_][A-Za-z0-9_]*`) of at least `minLen` characters. */
export function identifiers(text: string, minLen: number): string[] {
  return text.split(IDENT_SPLIT).filter((w) => w.length >= minLen && !/^[0-9]/.test(w));
}

/** The words bf-index drops from a keyword query. */
export const STOPWORDS: ReadonlySet<string> = new Set([
  'the', 'and', 'for', 'where', 'what', 'how', 'does', 'is', 'are', 'of', 'to', 'in', 'on', 'we', 'do',
  'it', 'a', 'an', 'with', 'that', 'this', 'which', 'who', 'when', 'be', 'or', 'by', 'from', 'at', 'as',
]);

/** The distinct, stopword-free query terms (bf-index `fts_query`, without the FTS syntax). */
export function queryTerms(text: string): string[] {
  const seen = new Set<string>();
  for (const t of codeTokenize(text)) if (t.length >= 2 && !STOPWORDS.has(t)) seen.add(t);
  return [...seen];
}
