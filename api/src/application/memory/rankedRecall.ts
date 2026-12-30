/**
 * The body of ONE governed recall, between "the cache missed" and "the answer is cached":
 * load the arms (memory stores + the knowledge arm), rank them as one list, keep one entry
 * per source, and cut to the caller's budget. `memoryService.recall` owns the scope, the cache
 * and the return seam; this module owns what is ranked and how much of it is sent.
 */
import { memoryEmbeddingText, memoryRecallRelevance, rankMemoryArms } from '@builderforce/agent-tools/recall';
import { dedupeBySpecificity } from '../../domain/memory/memoryScope';
import type { MemoryEntry, MemoryRecallKnowledgeState, MemoryScopeKind } from '@builderforce/agent-tools';
import type { MemoryScopeContext, ResolvedScope } from '../../domain/memory/memoryScope';
import type { Env } from '../../env';
import { cutRecall } from '../llm/retrievalK';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { memoryQueryVector } from './memoryEmbeddingPolicy';
import type { RecallArmSource } from './recallArms';
import { dedupeBySource, loadKnowledgeArm, recallEntryOf, settleKnowledgeState, type KnowledgeArm } from './recallKnowledgeArm';

/** Candidates pulled per arm per scope, as a multiple of the caller's limit —
 *  the same widening on-prem hybrid retrieval uses before it fuses. */
const CANDIDATE_MULTIPLIER = 4;

/** What one recall caches: the entries, and the knowledge arm's state when it had one. */
export interface RankedRecall {
  entries: MemoryEntry[];
  knowledge?: MemoryRecallKnowledgeState;
}

export interface RankedRecallInput {
  env: Env;
  ctx: MemoryScopeContext;
  chain: ResolvedScope[];
  query: string;
  /** The caller's limit, already clamped. Never exceeded. */
  n: number;
  armSource: RecallArmSource;
  /** The knowledge arm opened at the boundary; null = this recall has none. */
  knowledge: KnowledgeArm | null;
  now: number;
}

export async function loadRankedRecall(input: RankedRecallInput): Promise<RankedRecall> {
  const { env, ctx, chain, query, n } = input;
  // The semantic arm needs a query vector; without one (no key, or the vendor
  // failed) recall is the lexical arm alone, which is the pre-1134 behaviour.
  // One query vector, from the same embedder every row is stamped with.
  const queryVector = memoryQueryVector(env, query).catch((error: unknown) => {
    reportCaughtError(error, { source: 'memory-service', operation: 'query-embedding', level: 'warning' });
    return null;
  });
  // Pull more candidates per arm than the caller asked for, so fusion has
  // something to choose between rather than re-ordering the final N.
  const perArm = n * CANDIDATE_MULTIPLIER;
  const [arms, knowledge] = await Promise.all([
    input.armSource.load({ tenantId: ctx.tenantId, chain, query, perArm, queryVector }),
    input.knowledge ? loadKnowledgeArm(input.knowledge, ctx, query, perArm) : Promise.resolve(null),
  ]);
  // Knowledge hits join the lexical arm: the same BM25 relevance, the same floor, one list.
  const text = knowledge?.rows.length ? [...arms.text, ...knowledge.rows] : arms.text;
  const ranked = dedupeBySource(rankMemoryArms(arms.vector, text, input.now, memoryRecallRelevance(query), {
    // A narrow override shadows its wider default even if it fails the relevance floor.
    collapse: fused => dedupeBySpecificity(fused.map(candidate => ({
      ...candidate, key: candidate.row.key, scope: candidate.row.scopeKind as MemoryScopeKind,
    }))),
  }));
  // The cut: `n` as before, or reranked (C6) / adaptively sized (C4) when on.
  // The cache key holds the REQUESTED `n`, so an adaptive cut never fragments it.
  const entries = await cutRecall<MemoryEntry>({
    env,
    tenantId: ctx.tenantId,
    query,
    ranked: ranked.map(({ row, score }) => ({ row: recallEntryOf(row, row.scopeKind as MemoryScopeKind), score })),
    requested: n,
    textOf: (row) => memoryEmbeddingText(row.key, row.content),
  });
  return knowledge ? { entries, knowledge: settleKnowledgeState(knowledge.state, entries) } : { entries };
}
