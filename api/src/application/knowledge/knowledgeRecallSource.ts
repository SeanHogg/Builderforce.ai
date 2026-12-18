/**
 * knowledgeRecallSource — the project's knowledge index as `memory_recall`'s knowledge arm (MEM-02).
 *
 * The PORT the recall boundary reads ({@link KnowledgeRecallSource}) and its ONE production
 * adapter ({@link projectKnowledgeRecallSource}). The adapter adds no query of its own:
 *
 *   roots     `listKnowledgeScopes` (the cached scopes list) + the project's linked repository
 *             (`RepoGraphPort.linked`) — the same two places every knowledge read names roots from;
 *   search    `searchKnowledgeGraph` per root — THE canonical knowledge query (graph cards, the
 *             deterministic index per graph digest, L1 + R2);
 *   text      the ref → card text map cached beside each index (`knowledgeCardTexts`) — the
 *             text the index matched, so recall's relevance floor judges a knowledge hit on
 *             what it was found by.
 *
 * Opening is cheap on purpose: it runs on EVERY recall, cache hits included, because its
 * revision is part of the recall cache key. The plan (roots + revision) is cached per
 * knowledge version ({@link RECALL_PLAN_TTL_SECONDS}), so a warm open is one cache read.
 *
 * Tenancy is decided once, by the (tenant, project) the adapter is built for — the run's own
 * scope, never the query. Every hit is stamped with that owner so the recall arm can refuse a
 * hit from anywhere else BEFORE ranking (defence in depth: a wrongly bound source leaks nothing).
 */
import { fileRefOf, pathOfRef, sha256Hex, type NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import { sourcePathOf } from '@builderforce/agent-tools';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { getOrSetCachedWhen } from '../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { knowledgePortsFor, type KnowledgePorts } from './knowledgeComposition';
import { searchKnowledgeGraph } from './knowledgeIndexPort';
import { listKnowledgeScopes } from './listKnowledge';
import type { KnowledgeScope } from './knowledgePorts';

const SOURCE = 'application/knowledge/knowledgeRecallSource.ts';
/** Roots one recall searches at most — bounded work per turn, the linked repository first. */
export const MAX_RECALL_ROOTS = 4;
/** How long an opened plan is reused: the linked head's own commit cache is as long. */
export const RECALL_PLAN_TTL_SECONDS = 60;

/** One knowledge index hit, resolved to its node, owner and revision. */
export interface KnowledgeRecallHit {
  /** The owner the source was bound to — checked by the recall arm before ranking. */
  tenantId: number;
  projectId: number;
  rootId: string;
  /** The graph node ref (the index card id). */
  ref: string;
  /** The node kind (`file`, `section`, `entity`, `claim`, `fact`, …). */
  kind: string;
  /** The card text the index matched. */
  text: string;
  /** The root-relative file path of the hit, or the ref when it has none (an entity, a fact). */
  source: string;
  /** The commit the hit's knowledge reflects when known, else the index digest. */
  revision: string;
  /** PageRank importance of the node, 0–1. */
  importance: number;
  /** The node itself is stale (a judgement whose source changed since): never recalled. */
  nodeStale: boolean;
  /** The root's review is behind the code it describes. */
  rootStale: boolean;
}

/** The roots a recall will search, opened once per recall at the boundary. */
export interface KnowledgeRecallSnapshot {
  /** Token naming the knowledge version and every searched root's revision; part of the recall cache key. '' when there is no root. */
  revision: string;
  /** How many roots are searched (0 = nothing indexed for the project). */
  roots: number;
  /**
   * At most `k` hits across every root, best first by index score. A root that fails is
   * reported and skipped; only when EVERY root fails does this throw.
   */
  search(query: string, k: number): Promise<KnowledgeRecallHit[]>;
}

/** Port: the knowledge index of ONE (tenant, project), as recall reads it. */
export interface KnowledgeRecallSource {
  tenantId: number;
  projectId: number;
  open(): Promise<KnowledgeRecallSnapshot>;
}

/** One root as recall searches it. */
export interface RecallRootPlan {
  rootId: string;
  /** What the root is known at: its review digest and commit. */
  token: string;
  /** The commit the root's nodes reflect, when known. */
  commitSha: string | null;
  stale: boolean;
}

/** What one open decides, cached per knowledge version. */
export interface RecallPlan {
  revision: string;
  roots: RecallRootPlan[];
  /** False when the linked repository's head could not be read: such a plan is used once, never cached. */
  headKnown: boolean;
}

/**
 * The roots to search, pure: the linked repository first (its knowledge is the live code), then
 * the most recently reviewed scopes, deduplicated, at most {@link MAX_RECALL_ROOTS}.
 *
 * Stale: the linked repository's review ran at a commit that is not its head — the reviewed
 * judgements describe code that has moved on, so its revision is the REVIEWED commit (what its
 * nodes reflect), never the head. A reviewed folder with no linked head is never called stale
 * here: there is no newer revision to compare it with.
 */
export function planRecallRoots(
  scopes: readonly KnowledgeScope[],
  linked: { rootId: string; headSha: string | null } | null,
): RecallRootPlan[] {
  const byId = new Map(scopes.map((s) => [s.rootId, s] as const));
  const plans: RecallRootPlan[] = [];
  if (linked) {
    const reviewed = byId.get(linked.rootId);
    const reviewedAt = reviewed?.commitSha ?? null;
    const stale = !!(reviewedAt && linked.headSha && reviewedAt.toLowerCase() !== linked.headSha.toLowerCase());
    plans.push({
      rootId: linked.rootId,
      token: `${linked.rootId}:${reviewed?.lastDigest ?? '-'}:${linked.headSha ?? '-'}`,
      commitSha: stale ? (reviewedAt ?? reviewed?.lastDigest ?? null) : (linked.headSha ?? reviewedAt),
      stale,
    });
  }
  const reviewedFirst = [...scopes].sort((a, b) => (b.lastReviewedAt ?? '').localeCompare(a.lastReviewedAt ?? ''));
  for (const scope of reviewedFirst) {
    if (plans.length >= MAX_RECALL_ROOTS) break;
    if (plans.some((p) => p.rootId === scope.rootId)) continue;
    plans.push({
      rootId: scope.rootId,
      token: `${scope.rootId}:${scope.lastDigest ?? '-'}:${scope.commitSha ?? '-'}`,
      commitSha: scope.commitSha ?? null,
      stale: false,
    });
  }
  return plans.slice(0, MAX_RECALL_ROOTS);
}

/** The recall revision: the knowledge version plus every root's token, so a write that bumps only the version is a new key. */
export function recallRevisionOf(version: string, roots: readonly RecallRootPlan[]): string {
  if (roots.length === 0) return '';
  return sha256Hex([`v:${version}`, ...roots.map((p) => p.token)].join('\n')).slice(0, 24);
}

export const recallPlanCacheKey = (tenantId: number, projectId: number, version: string): string =>
  `krp:v1:${tenantId}:${projectId}:${version}`;

/** The root-relative FILE path a ref names (a section's file), else the ref itself. */
export function recallSourceOf(ref: string, rootId: string): string {
  const fileRef = ref.startsWith('src:') ? fileRefOf(ref as NodeRef) : ref;
  return sourcePathOf(fileRef, rootId) ?? pathOfRef(fileRef) ?? ref;
}

async function loadRecallPlan(ports: KnowledgePorts, version: string): Promise<RecallPlan> {
  const [scopes, linked] = await Promise.all([listKnowledgeScopes(ports.graph), ports.graph.repo.linked()]);
  let headSha: string | null = null;
  if (linked) {
    headSha = await linked.sha().catch((error: unknown) => {
      reportCaughtError(error, { source: SOURCE, operation: 'linked-head', level: 'warning', context: { rootId: linked.rootId } });
      return null;
    });
  }
  const roots = planRecallRoots(scopes, linked ? { rootId: linked.rootId, headSha } : null);
  return { revision: recallRevisionOf(version, roots), roots, headKnown: !linked || headSha != null };
}

/** The plan for the current knowledge version: cached when complete, so a warm open costs one cache read. */
async function openRecallPlan(ports: KnowledgePorts): Promise<RecallPlan> {
  const version = await ports.graph.version();
  return getOrSetCachedWhen(
    ports.graph.cacheEnv,
    recallPlanCacheKey(ports.tenantId, ports.projectId, version),
    () => loadRecallPlan(ports, version),
    // A head that could not be read must not pin the "-" token for the whole TTL.
    (plan) => plan.headKnown,
    { kvTtlSeconds: RECALL_PLAN_TTL_SECONDS, l1TtlMs: RECALL_PLAN_TTL_SECONDS * 1000 },
  );
}

/** A hit with its index score, for the cross-root merge. */
export type ScoredRecallHit = KnowledgeRecallHit & { score: number };

async function searchRoot(ports: KnowledgePorts, plan: RecallRootPlan, query: string, k: number): Promise<ScoredRecallHit[]> {
  const found = await searchKnowledgeGraph({ graph: ports.graph, index: ports.index }, { rootId: plan.rootId, query, k });
  if (!found || found.result.hits.length === 0) return [];
  const ids = new Set(found.result.hits.map((h) => h.id));
  const nodes = new Map(found.graph.nodes.filter((n) => ids.has(n.ref)).map((n) => [n.ref as string, n] as const));
  const texts = await found.texts();
  const revision = plan.commitSha ?? found.result.digest;
  return found.result.hits.flatMap((hit) => {
    const node = nodes.get(hit.id);
    if (!node) return [];
    return [{
      tenantId: ports.tenantId,
      projectId: ports.projectId,
      rootId: plan.rootId,
      ref: node.ref,
      kind: node.kind,
      text: texts[hit.id] ?? node.label,
      source: recallSourceOf(node.ref, plan.rootId),
      revision,
      importance: node.importance,
      nodeStale: node.stale === true,
      rootStale: plan.stale,
      score: hit.score,
    }];
  });
}

/**
 * Every root searched at once; a failing root is reported and skipped. The hits are merged
 * best-first by score across roots, then cut to `k`, so the best root's hits are never
 * displaced by an earlier root's weak ones. Throws only when every root failed.
 */
export async function searchRecallRoots(
  roots: readonly RecallRootPlan[],
  searchOne: (plan: RecallRootPlan) => Promise<ScoredRecallHit[]>,
  k: number,
): Promise<KnowledgeRecallHit[]> {
  const settled = await Promise.allSettled(roots.map(searchOne));
  const hits: ScoredRecallHit[] = [];
  const failures: unknown[] = [];
  settled.forEach((outcome, i) => {
    if (outcome.status === 'fulfilled') {
      hits.push(...outcome.value);
      return;
    }
    failures.push(outcome.reason);
    reportCaughtError(outcome.reason, { source: SOURCE, operation: 'search-root', level: 'warning', context: { rootId: roots[i]?.rootId } });
  });
  if (roots.length > 0 && failures.length === roots.length) throw failures[0];
  return hits
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map(({ score: _score, ...hit }) => hit);
}

/** The production source: the project's knowledge ports, composed once per recall. */
export function projectKnowledgeRecallSource(env: Env, db: Db, tenantId: number, projectId: number): KnowledgeRecallSource {
  return {
    tenantId,
    projectId,
    async open() {
      const ports = knowledgePortsFor(env, db, tenantId, projectId);
      const plan = await openRecallPlan(ports);
      return {
        revision: plan.revision,
        roots: plan.roots.length,
        search: (query, k) => searchRecallRoots(plan.roots, (root) => searchRoot(ports, root, query, k), k),
      };
    },
  };
}
