/**
 * The KNOWLEDGE ARM of governed recall (MEM-02): the project's knowledge index, read through
 * THE canonical knowledge query (`knowledgeRecallSource.ts` → `searchKnowledgeGraph`), turned
 * into recall candidates that rank in the SAME list as memory facts.
 *
 *   open    at the recall boundary, from the caller's visible scope chain (never the query): no
 *           project scope → no arm. Its revision token joins the recall cache key, so a new
 *           review, pack, commit or knowledge write is a new key.
 *   load    search → refuse, BEFORE ranking, every hit from another tenant/project, every
 *           secret-bearing source (`isSecretPath`, the platform's one "never read this file"
 *           rule), every stale node and every graph FACT node (the memory arm is the authority
 *           for facts: it applies expiry, the graph's cached copy does not) → bound the count
 *           and the text → candidate rows.
 *   rank    the rows join the lexical arm, so they are scored by the same BM25 relevance and
 *           must clear the same floor (`recallRelevance.ts`) as a fact.
 *   dedupe  {@link dedupeBySource}: one knowledge entry per source; a fact is never dropped
 *           for a knowledge hit about the same file.
 *   settle  {@link settleKnowledgeState}: `stale` only when a RETURNED entry came from a root
 *           whose review is behind its code.
 *
 * A knowledge failure never fails the recall: it is reported and the facts come back alone with
 * an explicit `unavailable` state (never cached). Knowledge holds no agent-private memory, so the
 * arm cannot surface another agent's fact.
 */
import { queryTerms } from '@builderforce/agent-tools/recall';
import { factRef } from '@seanhogg/builderforce-memory/knowledge';
import type { MemoryEntry, MemoryRecallKnowledgeState, MemoryScopeKind } from '@builderforce/agent-tools';
import type { MemoryScopeContext, ResolvedScope } from '../../domain/memory/memoryScope';
import { errorMessageOf } from '../../domain/shared/errors';
import type { KnowledgeRecallHit, KnowledgeRecallSnapshot, KnowledgeRecallSource } from '../knowledge/knowledgeRecallSource';
import type { FactFileAnchor } from '../llm/projectFactsStore';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { isSecretPath } from '../repos/sources/RepoSource';
import type { RecalledRow } from './recallArms';

const SOURCE = 'memory-service';
/** The most text one knowledge hit puts in front of the model. */
export const KNOWLEDGE_TEXT_MAX_CHARS = 600;
/** The `origin` a knowledge entry reports. */
export const KNOWLEDGE_ORIGIN = 'knowledge';
/** The graph node kind of a stored fact: never recalled through this arm. */
const FACT_NODE_KIND = 'fact';

/** The arm as opened at the recall boundary. */
export interface KnowledgeArm {
  /** The recall cache-key segment: the snapshot's revision, or the unavailable marker. */
  token: string;
  snapshot: KnowledgeRecallSnapshot | null;
  /** Why the arm could not open (the snapshot is then null). */
  unavailable?: string;
}

/** A knowledge candidate as the ranker sees it: a recall row plus where it came from. */
export type KnowledgeRow = RecalledRow & {
  knowledge: { source: string; revision: string; rootId: string; stale: boolean };
};

export const isKnowledgeRow = (row: RecalledRow): row is KnowledgeRow => 'knowledge' in row;

/** The cache-key segment of a recall with (or without) a knowledge arm. */
export const knowledgeCacheToken = (arm: KnowledgeArm | null): string => (arm ? arm.token : '-');

/** Whether a recall result may be cached: an unreadable index must not outlive the outage. */
export const isCacheableRecall = (recalled: { knowledge?: MemoryRecallKnowledgeState }): boolean =>
  recalled.knowledge?.state !== 'unavailable';

/**
 * Open the arm for the caller's visible scope chain. Null when there is no arm to open: no
 * source wired, or no project in the chain (a tenant-, ticket- or agent-only recall has no knowledge).
 */
export async function openKnowledgeArm(
  source: KnowledgeRecallSource | undefined,
  ctx: MemoryScopeContext,
  chain: readonly ResolvedScope[],
): Promise<KnowledgeArm | null> {
  const project = chain.find((scope) => scope.kind === 'project' && scope.id > 0);
  if (!source || !project) return null;
  if (source.tenantId !== ctx.tenantId || source.projectId !== project.id) {
    const reason = 'knowledge source is bound to another scope';
    reportCaughtError(new Error(reason), { source: SOURCE, operation: 'knowledge-open', level: 'warning' });
    return { token: 'k-unavailable', snapshot: null, unavailable: reason };
  }
  try {
    const snapshot = await source.open();
    return { token: `k${snapshot.revision || '-'}`, snapshot };
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'knowledge-open', level: 'warning' });
    return { token: 'k-unavailable', snapshot: null, unavailable: errorMessageOf(error) };
  }
}

/**
 * Whether a hit may reach ranking: the caller's own tenant and project, a live non-fact node, a non-secret source.
 * THE rule a knowledge hit is admitted by — the run's knowledge recall port applies it too (`runtime/cloudRecall.ts`).
 */
export function isAdmissibleKnowledgeHit(hit: KnowledgeRecallHit, ctx: Pick<MemoryScopeContext, 'tenantId' | 'projectId'>): boolean {
  return hit.tenantId === ctx.tenantId
    && hit.projectId === ctx.projectId
    && hit.kind !== FACT_NODE_KIND
    && !hit.nodeStale
    && !isSecretPath(hit.source);
}

function toKnowledgeRow(hit: KnowledgeRecallHit): KnowledgeRow {
  return {
    id: `knowledge:${hit.ref}`,
    key: hit.ref,
    content: hit.text.slice(0, KNOWLEDGE_TEXT_MAX_CHARS),
    scopeKind: 'project',
    origin: KNOWLEDGE_ORIGIN,
    expiresAt: null,
    vectorScore: 0,
    importance: Number.isFinite(hit.importance) ? hit.importance : 0.5,
    updatedAt: null,
    knowledge: { source: hit.source, revision: hit.revision, rootId: hit.rootId, stale: hit.rootStale },
  };
}

/** The arm's candidates for one recall and its state before ranking. Never throws. */
export async function loadKnowledgeArm(
  arm: KnowledgeArm,
  ctx: MemoryScopeContext,
  query: string,
  perArm: number,
): Promise<{ rows: KnowledgeRow[]; state: MemoryRecallKnowledgeState }> {
  const snapshot = arm.snapshot;
  if (!snapshot) return { rows: [], state: { state: 'unavailable', reason: arm.unavailable ?? 'knowledge index unavailable' } };
  const revision = snapshot.revision ? { revision: snapshot.revision } : {};
  if (snapshot.roots === 0) return { rows: [], state: { state: 'empty', reason: 'no knowledge root is indexed for this project' } };
  if (queryTerms(query).length === 0) return { rows: [], state: { state: 'empty', ...revision, reason: 'the query has no content terms' } };

  let hits: KnowledgeRecallHit[];
  try {
    hits = await snapshot.search(query, perArm);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'knowledge-search', level: 'warning' });
    return { rows: [], state: { state: 'unavailable', ...revision, reason: errorMessageOf(error) } };
  }
  if (hits.length === 0) return { rows: [], state: { state: 'empty', ...revision, reason: 'the index returned no candidate' } };

  const rows = hits.filter((hit) => isAdmissibleKnowledgeHit(hit, ctx)).slice(0, perArm).map(toKnowledgeRow);
  return { rows, state: { state: 'ok', ...revision } };
}

/**
 * The arm's state as the caller sees it, from what was RETURNED: `stale` when at least one
 * returned knowledge entry came from a root whose review is behind its code — a stale root
 * whose hits were all cut is not the caller's concern.
 */
export function settleKnowledgeState(state: MemoryRecallKnowledgeState, entries: readonly MemoryEntry[]): MemoryRecallKnowledgeState {
  if (state.state !== 'ok') return state;
  const staleRoots = [...new Set(entries.filter((e) => e.kind === 'knowledge' && e.stale).map((e) => e.root ?? e.source ?? e.key))];
  if (staleRoots.length === 0) return state;
  return { ...state, state: 'stale', reason: `review behind its code: ${staleRoots.join(', ')}` };
}

/**
 * The sources a candidate speaks for. A knowledge hit: its node and its file. A fact: its own
 * node identity and the files it is anchored to.
 */
function sourcesOf(row: RecalledRow): { ref: string; paths: string[] } {
  if (isKnowledgeRow(row)) return { ref: `ref:${row.key}`, paths: [`path:${row.knowledge.source}`] };
  const anchors = (row as RecalledRow & { fileAnchors?: FactFileAnchor[] | null }).fileAnchors ?? [];
  return { ref: `ref:${factRef(row.key)}`, paths: anchors.map((a) => `path:${a.path}`) };
}

/**
 * One knowledge entry per source, best first:
 *   - a knowledge hit is dropped when a higher-ranked entry (fact or knowledge) already speaks
 *     for its node or its file;
 *   - a fact is dropped only when a higher-ranked knowledge hit IS that fact (same `ref:`
 *     identity) — never because a knowledge hit is about the same file. A fact is a belief
 *     the memory arm governs; a file card is a lead.
 * Two facts about one file are two beliefs and both stay.
 */
export function dedupeBySource<C extends { row: RecalledRow }>(ranked: readonly C[]): C[] {
  const claimed = new Set<string>();
  const knowledgeRefs = new Set<string>();
  const kept: C[] = [];
  for (const candidate of ranked) {
    const { ref, paths } = sourcesOf(candidate.row);
    const knowledge = isKnowledgeRow(candidate.row);
    if (knowledge ? [ref, ...paths].some((s) => claimed.has(s)) : knowledgeRefs.has(ref)) continue;
    claimed.add(ref);
    for (const path of paths) claimed.add(path);
    if (knowledge) knowledgeRefs.add(ref);
    kept.push(candidate);
  }
  return kept;
}

/** The wire entry of a ranked row: a fact as before; a knowledge hit with its source and revision. */
export function recallEntryOf(row: RecalledRow, scope: MemoryScopeKind): MemoryEntry {
  const entry: MemoryEntry = {
    key: row.key,
    content: row.content,
    scope,
    origin: row.origin,
    expiresAt: row.expiresAt ? new Date(row.expiresAt).toISOString() : null,
  };
  if (!isKnowledgeRow(row)) return entry;
  return {
    ...entry,
    kind: 'knowledge',
    source: row.knowledge.source,
    revision: row.knowledge.revision,
    root: row.knowledge.rootId,
    ...(row.knowledge.stale ? { stale: true } : {}),
  };
}
