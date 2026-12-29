/**
 * Project Evermind head — the registry half: R2 layout, the head shape, the per-project
 * cache version token, and the cached head read every other module builds on.
 *
 * R2 layout (UPLOADS), one immutable folder per version so every replica read is
 * coherent and the per-isolate model cache (loadEvermindModel) is always safe:
 *   evermind/project/<tenantId>/<projectId>/v<version>/model.evermind
 *   evermind/project/<tenantId>/<projectId>/v<version>/tokenizer.json
 *
 * Head resolution is served through the canonical read-through cache, keyed by a
 * per-project version token bumped on every seed / merge, so a learn never serves
 * a stale head.
 */
import { and, eq } from 'drizzle-orm';
import { projectEvermind } from '../../../infrastructure/database/schema';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getOrSetCached, getCacheVersion, bumpCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import { codingEvalFromRow, type EvermindCodingEval } from '../evermindCodingGate';

/** R2 key prefix under which per-project Evermind model versions live. */
export const PROJECT_EVERMIND_ROOT = 'evermind/project';

/** Learning modes (mirrors the `mode` column). */
export type ProjectEvermindMode = 'connected' | 'offline-frozen';

export interface ProjectEvermindHead {
  tenantId: number;
  projectId: number;
  name: string;
  /** Current canonical version. 0 = not yet seeded (no model in R2). */
  version: number;
  mode: ProjectEvermindMode;
  contributions: number;
  /**
   * Opt-in consumer flag. When true AND seeded, agent runs for this project resolve
   * their inference model to {@link ref} — see {@link resolveProjectInferenceModel}.
   */
  inferenceEnabled: boolean;
  /**
   * Optional frontier-LLM teacher (any gateway model id). When set, the coordinator
   * distills: it adapts the SSM on that model's exemplar for each run instead of the
   * raw run text. null = self-learning on raw text only. See {@link setProjectEvermindTeacher}.
   */
  teacherModel: string | null;
  /** ISO timestamp of the last merged contribution, or null if never learned. */
  lastLearnedAt: string | null;
  /** Immutable ref usable by {@link loadEvermindModel}; null when unseeded. */
  ref: string | null;
  /**
   * ISO timestamp at which the head was AUTO-QUARANTINED — inference was force-disabled
   * because it produced incoherent output on {@link QUARANTINE_FAILURE_STREAK} consecutive
   * serves. null = never quarantined (or cleared by a manual re-enable). See
   * {@link recordEvermindServeOutcome}.
   */
  quarantinedAt: string | null;
  /** Human-readable reason the head was quarantined (shown in the console). null when not. */
  quarantineReason: string | null;
  /**
   * The latest recorded CODING eval (Evermind's score vs the frontier baseline's on the
   * same eval, stamped with the version it scored), or null/absent when never
   * evaluated. Read only through the ONE coding gate, {@link evermindQualifiesForCoding}.
   */
  codingEval?: EvermindCodingEval | null;
}

/** What a project's model is called until someone names it. */
export const DEFAULT_PROJECT_MODEL_NAME = 'Project model';
/** The name column's default (migration 0258), still stored on rows nobody named. */
const RETIRED_DEFAULT_NAME = 'Project Evermind';

function headName(stored: string | undefined): string {
  return !stored || stored === RETIRED_DEFAULT_NAME ? DEFAULT_PROJECT_MODEL_NAME : stored;
}

/** Stable base path for a project's model versions. */
export function projectEvermindBase(tenantId: number, projectId: number): string {
  return `${PROJECT_EVERMIND_ROOT}/${tenantId}/${projectId}`;
}

/**
 * Immutable per-version ref. The objects live at `<ref>/model.evermind` and
 * `<ref>/tokenizer.json`, i.e. the SAME layout `loadEvermindModel` expects, so
 * the existing R2 loader + per-isolate cache serve a project model unchanged.
 */
export function projectEvermindRef(tenantId: number, projectId: number, version: number): string {
  return `${projectEvermindBase(tenantId, projectId)}/v${version}`;
}

/**
 * The cache namespace of a project's Evermind head reads. A cache key, never a model ref: it is spelled
 * from this constant so the own-model ref guard (`scripts/lib/ownModelRef.mjs`) can flag every ref built
 * by hand from the bare prefix. The value is unchanged, so no live cache entry is orphaned.
 */
export const PROJECT_EVERMIND_CACHE_NS = 'project_evermind';

/** Per-project cache version key — bumped on every seed / merge. */
export function versionKey(tenantId: number, projectId: number): string {
  return `${PROJECT_EVERMIND_CACHE_NS}:${tenantId}:${projectId}`;
}

/**
 * Drop every cached read of a project's Evermind head (L1 + KV, all isolates) — the ONE
 * invalidation every writer calls after a seed, merge, mode change or inference toggle,
 * so a head read that follows a write sees the write. Exported so a caller that seeds
 * through an injected port (the Brain learn gate's test) can invalidate exactly as the
 * real seeder does.
 */
export async function invalidateProjectEvermindHead(env: Env, tenantId: number, projectId: number): Promise<void> {
  await bumpCacheVersion(env, versionKey(tenantId, projectId));
}

function toMode(raw: string | null | undefined): ProjectEvermindMode {
  return raw === 'offline-frozen' ? 'offline-frozen' : 'connected';
}

/**
 * Resolve the current head for a project (cached, version-token keyed). Returns
 * an unseeded head (version 0, ref null) when no row exists yet, so callers can
 * uniformly branch on `version === 0`.
 */
export async function getProjectEvermindHead(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<ProjectEvermindHead> {
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:head:${tenantId}:${projectId}:v:${token}`,
    async (): Promise<ProjectEvermindHead> => {
      const [row] = await db
        .select()
        .from(projectEvermind)
        .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)))
        .limit(1);
      if (!row || row.version <= 0) {
        return { tenantId, projectId, name: headName(row?.name), version: 0, mode: toMode(row?.mode), contributions: row?.contributions ?? 0, inferenceEnabled: row?.inferenceEnabled ?? false, teacherModel: row?.teacherModel ?? null, lastLearnedAt: row?.lastLearnedAt?.toISOString() ?? null, ref: null, quarantinedAt: row?.quarantinedAt?.toISOString() ?? null, quarantineReason: row?.quarantineReason ?? null, codingEval: row ? codingEvalFromRow(row) : null };
      }
      return {
        tenantId,
        projectId,
        name: headName(row.name),
        version: row.version,
        mode: toMode(row.mode),
        contributions: row.contributions,
        inferenceEnabled: row.inferenceEnabled,
        teacherModel: row.teacherModel ?? null,
        lastLearnedAt: row.lastLearnedAt?.toISOString() ?? null,
        ref: projectEvermindRef(tenantId, projectId, row.version),
        quarantinedAt: row.quarantinedAt?.toISOString() ?? null,
        quarantineReason: row.quarantineReason ?? null,
        codingEval: codingEvalFromRow(row),
      };
    },
    { kvTtlSeconds: 60 },
  );
}
