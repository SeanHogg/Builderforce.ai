/**
 * A {@link RecallArmSource} over the labeled recall fixture — the production arm source's
 * SQL, re-stated over an array so the REAL ranking + cut can be measured in CI.
 *
 * Each branch mirrors one production query:
 *   scoped lexical  ← recallArms.ts `dbRecallArmSource` (the `agent_memory` select):
 *                     tenant_id = caller, scope ∈ chain minus project (kind + scope_id +
 *                     agent_ref, agentMemoryFacts.ts:25), unexpired, content ILIKE any
 *                     `queryTerms(query)` term (no terms → no content filter), ORDER BY
 *                     importance DESC, updated_at DESC, LIMIT perArm.
 *   project lexical ← projectFactsRecall.ts:203 `loadProjectFactRecallArms` + :151
 *                     `activeProjectFacts`: tenant, project_id, source <> 'qa-cache',
 *                     superseded_by IS NULL, unexpired; same ILIKE + order + limit.
 *   scoped vector   ← memorySemanticRecall.ts:64 `annRecallScoped`: same tenant/scope/expiry
 *                     filter, ORDER BY distance, LIMIT perArm, vectorScore = greatest(0, 1 - cosine distance).
 *   project vector  ← memorySemanticRecall.ts:112 `annRecallProject` + projectFactsRecall.ts:233
 *                     hydration: the active-fact filter, nearest perArm, same vectorScore.
 *
 * Fixture → row: `scope.kind` is the row's scope_kind; a tenant row's scope_id is 0, an
 * agent row's is 0 with agent_ref = scope.id, a ticket row's is Number(scope.id); a project
 * doc is a `project_facts` row of project Number(scope.id). updated_at = `now` − ageDays.
 */

import type { RecallBenchmarkFixture, RecallCorpusDoc } from '@seanhogg/builderforce-memory/eval';
import type { ResolvedScope } from '../../../domain/memory/memoryScope';
import { queryTerms } from '../../../domain/shared/queryTerms';
import { QA_CACHE_SOURCE } from '../../llm/projectFactsStore';
import { memoryEmbeddingText } from '../memoryEmbedding';
import type { RecallArmInput, RecallArmSource, RecallArms, RecalledRow } from '../recallArms';
import { fixtureCosine, fixtureEmbed } from './fixtureEmbedder';

/** The fixture's clock: every `ageDays` and the eval's ranking `now` are measured from it. */
export const FIXTURE_EPOCH_MS = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;

/** The metadata every fixture doc carries (see README). */
export interface FixtureDocMetadata {
  tenantId: number;
  key: string;
  importance: number;
  ageDays: number;
  origin: string;
  expired?: boolean;
  superseded?: boolean;
  qaCache?: boolean;
}

/** One fixture doc as the row its store would hold. */
interface FixtureRow {
  docId: string;
  tenantId: number;
  store: 'agent_memory' | 'project_facts';
  scopeKind: string;
  scopeId: number;
  agentRef: string;
  key: string;
  content: string;
  origin: string;
  source: string;
  importance: number;
  updatedAt: Date;
  expiresAt: Date | null;
  superseded: boolean;
  embedding: Float64Array;
}

export interface InMemoryArmSourceOptions {
  /** Run the vector arms (the "combined" system). False = lexical only. */
  vector: boolean;
  /** The clock rows are aged from and expiry is judged at. Default {@link FIXTURE_EPOCH_MS}. */
  now?: number;
}

export function fixtureMetadata(doc: RecallCorpusDoc): FixtureDocMetadata {
  return doc.metadata as unknown as FixtureDocMetadata;
}

function toRow(doc: RecallCorpusDoc, now: number): FixtureRow {
  const meta = fixtureMetadata(doc);
  const isProject = doc.scope.kind === 'project';
  const scopeId = doc.scope.kind === 'ticket' || isProject ? Number(doc.scope.id) : 0;
  return {
    docId: doc.id,
    tenantId: meta.tenantId,
    store: isProject ? 'project_facts' : 'agent_memory',
    scopeKind: doc.scope.kind,
    scopeId,
    agentRef: doc.scope.kind === 'agent' ? doc.scope.id : '',
    key: meta.key,
    content: doc.text,
    origin: meta.origin,
    source: meta.qaCache ? QA_CACHE_SOURCE : meta.origin,
    importance: meta.importance,
    updatedAt: new Date(now - meta.ageDays * DAY_MS),
    // A lapsed fact expired a day before the fixture's clock.
    expiresAt: meta.expired ? new Date(now - DAY_MS) : null,
    superseded: meta.superseded === true,
    embedding: fixtureEmbed(memoryEmbeddingText(meta.key, doc.text)),
  };
}

/** `content ILIKE '%term%'` for any term; no terms = no content predicate (as `or()` of nothing). */
function matchesLexically(row: FixtureRow, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;
  const content = row.content.toLowerCase();
  return terms.some((term) => content.includes(term));
}

/** ORDER BY importance DESC, updated_at DESC — then docId, where SQL would leave the tie unordered. */
function byImportanceThenRecency(a: FixtureRow, b: FixtureRow): number {
  return b.importance - a.importance || b.updatedAt.getTime() - a.updatedAt.getTime() || a.docId.localeCompare(b.docId);
}

function toRecalled(row: FixtureRow, vectorScore: number): RecalledRow {
  const isProject = row.store === 'project_facts';
  return {
    id: isProject ? `project:${row.key}` : `scoped:${row.scopeKind}:${row.key}`,
    key: row.key,
    content: row.content,
    scopeKind: row.scopeKind,
    // `projectFactCandidate` stamps every project row 'agent'.
    origin: isProject ? 'agent' : row.origin,
    expiresAt: row.expiresAt,
    vectorScore,
    importance: row.importance,
    updatedAt: row.updatedAt,
  };
}

/** Nearest `limit` rows by cosine, vectorScore = max(0, cosine) — `greatest(0, 1 - (v <=> q))`. */
function nearest(rows: readonly FixtureRow[], query: Float64Array, limit: number): RecalledRow[] {
  return rows
    .map((row) => ({ row, sim: fixtureCosine(row.embedding, query) }))
    .sort((a, b) => b.sim - a.sim || a.row.docId.localeCompare(b.row.docId))
    .slice(0, limit)
    .map(({ row, sim }) => toRecalled(row, Math.max(0, sim)));
}

function inChain(row: FixtureRow, scopes: readonly ResolvedScope[]): boolean {
  return scopes.some((s) => s.kind === row.scopeKind && s.id === row.scopeId && (s.kind === 'agent' ? s.ref ?? '' : '') === row.agentRef);
}

/**
 * The fixture's arm source. `input.queryVector` (the production embedder's literal) is
 * awaited but not used: the vector arms embed the query with the fixture embedder.
 */
export function inMemoryArmSource(fixture: RecallBenchmarkFixture, options: InMemoryArmSourceOptions): RecallArmSource {
  const now = options.now ?? FIXTURE_EPOCH_MS;
  const rows = fixture.corpus.map((doc) => toRow(doc, now));
  return {
    async load({ tenantId, chain, query, perArm, queryVector }: RecallArmInput): Promise<RecallArms> {
      await queryVector;
      const unexpired = (row: FixtureRow) => row.expiresAt === null || row.expiresAt.getTime() > now;
      const projectScope = chain.find((s) => s.kind === 'project');
      const scopedKinds = chain.filter((s) => s.kind !== 'project');

      const scoped = rows.filter((row) =>
        row.store === 'agent_memory' && row.tenantId === tenantId && inChain(row, scopedKinds) && unexpired(row));
      const project = projectScope
        ? rows.filter((row) =>
            row.store === 'project_facts' && row.tenantId === tenantId && row.scopeId === projectScope.id
            && row.source !== QA_CACHE_SOURCE && !row.superseded && unexpired(row))
        : [];

      const terms = queryTerms(query);
      const lexical = (pool: readonly FixtureRow[]) =>
        pool.filter((row) => matchesLexically(row, terms)).sort(byImportanceThenRecency).slice(0, perArm).map((row) => toRecalled(row, 0));
      const text = [...(scopedKinds.length > 0 ? lexical(scoped) : []), ...lexical(project)];

      if (!options.vector || !query.trim()) return { vector: [], text };
      const q = fixtureEmbed(query.trim());
      const vector = [...(scopedKinds.length > 0 ? nearest(scoped, q, perArm) : []), ...nearest(project, q, perArm)];
      return { vector, text };
    },
  };
}
