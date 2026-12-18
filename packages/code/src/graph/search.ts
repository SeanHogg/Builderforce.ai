/**
 * Keyword search over the map's definitions — the `semantic_search` a surface WITHOUT
 * a chunk index can still answer honestly. The ranking is the knowledge index's own
 * lexical engine (`LexicalIndex`, BM25 over `codeTokenize` terms) run over one small
 * document per definition (its name, twice, and its path), so `resolveMembership`
 * matches "membership" the way it does everywhere else; ties break by the file's
 * PageRank, so the definition the rest of the code depends on comes first. Hits carry
 * the signature line, not a body: there is no chunk text in the graph, so the caller
 * reads the hit's line next.
 */

import { LexicalIndex } from '@seanhogg/builderforce-memory/retrieval';
import { personalization } from './render.js';
import type { RepoGraph } from './repoGraph.js';
import { queryTerms } from './terms.js';
import { comparePaths, isUnderScopeDir, normalizeScopeDir } from '../walk/glob.js';

export interface RepoSymbolHit {
  path: string;
  line: number;
  symbol: string;
  signature: string;
  score: number;
}

export function searchRepoSymbols(
  repo: RepoGraph,
  query: string,
  opts: { limit: number; scope?: string | null },
): RepoSymbolHit[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];
  const scope = normalizeScopeDir(opts.scope);
  const lexical = new LexicalIndex();
  const scoped = new Map<string, (typeof repo.symbols)[number]>();
  repo.symbols.forEach((s, i) => {
    if (!isUnderScopeDir(s.path, scope)) return;
    const id = String(i);
    scoped.set(id, s);
    // A term matching the definition's NAME counts twice what one matching its path does.
    lexical.set(id, `${s.name} ${s.name} ${s.path}`);
  });
  const matches = lexical.search(terms.join(' '));
  if (matches.length === 0) return [];
  const rank = repo.graph.pagerank(personalization(repo, { maxTokens: 0, query }));
  const hits: RepoSymbolHit[] = matches.map(({ id, score }) => {
    const s = scoped.get(id)!;
    const i = repo.graph.indexOf(s.path);
    return { path: s.path, line: s.line, symbol: s.name, signature: s.signature, score: score + (i === undefined ? 0 : rank[i] ?? 0) };
  });
  hits.sort((a, b) => b.score - a.score || comparePaths(a.path, b.path) || a.line - b.line || comparePaths(a.symbol, b.symbol));
  return hits.slice(0, Math.max(1, opts.limit));
}
