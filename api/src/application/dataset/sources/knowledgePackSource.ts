/**
 * `knowledge-pack` — the project's own knowledge (its reviewed roots and uploaded packs) as a
 * dataset (docs/specs/own-model.md §4, closes OWN-G002). Deterministic templates, no model
 * calls: each stored fact becomes one question about its subject, answered by the fact's own
 * text; a corpus method (CPT) reads the fact text as raw corpus.
 *
 * Rows are grouped by the source document a fact is anchored to, so facts from one document
 * never land on both sides of the split (a held-out question about a document the model
 * trained on would measure recall, not generalisation).
 */
import type { CorpusRow, DatasetRow } from '@builderforce/model-artifact';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { pathKey } from '../../llm/projectFactsCodemap';
import { writtenGroup } from '../datasetGroup';
import type { DatasetSourceEntry } from './datasetSource';

/** One build reads at most this many facts (the import ceiling, for the same reason). */
export const MAX_KNOWLEDGE_ROWS = 5_000;

const ENTITY_PREFIX = 'ent:';

/** What a fact is about: an entity's name, else the file it is anchored to, else its source. */
export function factSubject(fact: StoredFact): string {
  if (fact.key.startsWith(ENTITY_PREFIX)) {
    const name = fact.key.split(':').slice(2).join(':').trim();
    if (name) return name;
  }
  return fact.fileAnchors[0]?.path || fact.source || fact.key;
}

/**
 * The split group: the document of the fact's FIRST anchor, by the identity the store matches roots with (`pathKey`: slashes,
 * `./` and case ignored). The root is left out, because a fact is read under whichever chosen root names ANY of its anchors, so
 * one document's facts can come through two roots; same-named files of unrelated roots sharing a group does no harm.
 *
 * The limit: a fact anchored to two documents belongs to the first one only, so facts of its second document may be held out
 * while it is trained on. Merging documents that share a fact is not the answer: chains of them could make one group of everything.
 */
export function factGroup(fact: StoredFact): string {
  return writtenGroup(pathKey(fact.fileAnchors[0]?.path ?? '') || fact.source || fact.key);
}

export function factQuestion(scopeTitle: string, subject: string): string {
  return `What does the ${scopeTitle} knowledge say about ${subject}?`;
}

/** The rows and corpus one root's facts produce (empty-content facts and repeats are skipped). */
export function knowledgeRows(scope: { rootId: string; title: string }, facts: readonly StoredFact[], seen: Set<string>): { rows: DatasetRow[]; corpus: CorpusRow[] } {
  const rows: DatasetRow[] = [];
  const corpus: CorpusRow[] = [];
  const title = scope.title.trim() || scope.rootId;
  for (const fact of facts) {
    const text = fact.content.trim();
    if (!text || seen.has(fact.key)) continue;
    seen.add(fact.key);
    const group = factGroup(fact);
    rows.push({ instruction: factQuestion(title, factSubject(fact)), output: text, group });
    corpus.push({ text, group });
  }
  return { rows, corpus };
}

function rootIdsOption(options: Record<string, unknown>): string[] | null {
  const value = options.rootIds;
  if (!Array.isArray(value)) return null;
  const ids = value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());
  return ids.length > 0 ? ids : null;
}

export const knowledgePackSource: DatasetSourceEntry = {
  id: 'knowledge-pack',
  reservesRow: false,
  async collect(input, ports) {
    const scopes = await ports.knowledge.scopes(input.tenantId, input.projectId);
    const wanted = rootIdsOption(input.options);
    const wantedIds = new Set(wanted);
    const chosen = wanted ? scopes.filter((s) => wantedIds.has(s.rootId)) : scopes;
    if (wanted && chosen.length !== wanted.length) {
      const known = new Set(scopes.map((s) => s.rootId));
      return { ok: false, code: 'invalid_options', error: `unknown knowledge root: ${wanted.filter((id) => !known.has(id)).join(', ')}` };
    }
    const seen = new Set<string>();
    const rows: DatasetRow[] = [];
    const corpus: CorpusRow[] = [];
    let sourceItems = 0;
    const factsOf = await ports.knowledge.facts(input.tenantId, input.projectId, chosen.map((s) => s.rootId));
    for (const scope of chosen) {
      if (rows.length >= MAX_KNOWLEDGE_ROWS) break;
      const facts = factsOf.get(scope.rootId) ?? [];
      sourceItems += facts.length;
      const out = knowledgeRows(scope, facts, seen);
      rows.push(...out.rows);
      corpus.push(...out.corpus);
    }
    if (rows.length === 0) return { ok: false, code: 'empty', error: 'This project has no stored knowledge facts to build a dataset from' };
    return {
      ok: true,
      sourceItems,
      rows: rows.slice(0, MAX_KNOWLEDGE_ROWS),
      corpus: corpus.slice(0, MAX_KNOWLEDGE_ROWS),
      meta: {
        name: input.name?.trim() || 'Project knowledge',
        capabilityPrompt: `Built from the project knowledge: ${chosen.map((s) => s.title.trim() || s.rootId).join(', ')}`,
      },
    };
  },
};
