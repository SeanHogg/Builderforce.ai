import { reportCaughtError } from '../observability/caughtErrorReporter';
/**
 * Project Evermind registry + R2 layout — the per-project, self-learning model.
 *
 * This is the read/registry half of the concurrent-learning architecture
 * ([[evermind-learning-architecture]]): the canonical project model lives in R2
 * as VERSIONED IMMUTABLE objects, and the `project_evermind` row (migration 0258)
 * tracks the current version + learning mode. Writes are funnelled through the
 * ProjectEvermindCoordinator Durable Object (the single serialized writer); this
 * module never mutates weights — it resolves the current head, seeds the base
 * version, and records the version bump the coordinator produces.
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
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { EvermindLM, EvermindModelPackage, BPETokenizer } from '@seanhogg/builderforce-memory-engine';
import {
  limbicSetpoints,
  homeostasis,
  applyLimbicDelta,
  appraiseAmygdala,
  appraiseTask,
  thalamusGate,
  basalGangliaExploreBias,
  type LimbicState,
  type LimbicSetpoints,
} from '@seanhogg/builderforce-memory-engine/limbic';
import { limbicTraits, type PsychProfile } from '@builderforce/agent-tools';
import { projectEvermind, ideAgents, ideProjects } from '../../infrastructure/database/schema';
import { aggregateProjectPsychometric } from '../persona/psychometricCatalog';
import { importProjectMemoryFacts } from '../memory/importProjectMemoryFacts';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { stripReasoningScratchpad } from '@builderforce/agent-loop';
import { getOrSetCached, getCacheVersion, bumpCacheVersion, invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { rankEvermindRecall, hashRecallQuery, type RankedEvermindRecall } from '@seanhogg/builderforce-memory/evermind';
import { tierRecallByChat } from './evermindChatTiering';
import type { RecordedSkipReason } from './evermindTeacher';
import type { EvermindCoherenceAssessment } from '@seanhogg/builderforce-memory/evermind';
import { codingEvalFromRow, evermindQualifiesForCoding, type EvermindCodingEval, type EvermindCodingGate } from './evermindCodingGate';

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

/** Per-project cache version key — bumped on every seed / merge. */
function versionKey(tenantId: number, projectId: number): string {
  return `project_evermind:${tenantId}:${projectId}`;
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
        return { tenantId, projectId, name: row?.name ?? 'Project Evermind', version: 0, mode: toMode(row?.mode), contributions: row?.contributions ?? 0, inferenceEnabled: row?.inferenceEnabled ?? false, teacherModel: row?.teacherModel ?? null, lastLearnedAt: row?.lastLearnedAt?.toISOString() ?? null, ref: null, quarantinedAt: row?.quarantinedAt?.toISOString() ?? null, quarantineReason: row?.quarantineReason ?? null, codingEval: row ? codingEvalFromRow(row) : null };
      }
      return {
        tenantId,
        projectId,
        name: row.name,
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

/** The IDE-build modalities that carry an Evermind of their own (`llm` = the retired alias). */
const EVERMIND_BUILD_MODALITIES = ['evermind', 'llm'];
/** Bound on the dedicated Evermind builds read under one container — a real project has a handful. */
const EVERMIND_BUILDS_CAP = 50;

const buildsUnderKey = (tenantId: number, projectId: number) => `evermind:builds-under:${tenantId}:${projectId}`;
const containerOfKey = (tenantId: number, projectId: number) => `evermind:container-of:${tenantId}:${projectId}`;
const targetChildrenKey = (tenantId: number, projectId: number) => `evermind:targets:children:${tenantId}:${projectId}`;

/**
 * The storage projects of the dedicated Evermind builds grouped under `projectId`,
 * NEWEST FIRST — the same order `/api/ide-projects` lists them, so the editor's
 * Evermind view and this resolver name the same build. Cached; dropped by
 * {@link invalidateEvermindGrouping} whenever a build is created, moved or deleted.
 */
async function evermindBuildsUnder(env: Env, db: Db, tenantId: number, projectId: number): Promise<number[]> {
  return getOrSetCached(
    env,
    buildsUnderKey(tenantId, projectId),
    async () => {
      const rows = await db
        .select({ sid: ideProjects.storageProjectId, createdAt: ideProjects.createdAt })
        .from(ideProjects)
        .where(and(
          eq(ideProjects.tenantId, tenantId),
          eq(ideProjects.containerProjectId, projectId),
          inArray(ideProjects.modality, EVERMIND_BUILD_MODALITIES),
        ))
        .limit(EVERMIND_BUILDS_CAP);
      return rows
        .filter((r) => Number.isInteger(r.sid) && r.sid > 0 && r.sid !== projectId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((r) => r.sid);
    },
    { kvTtlSeconds: 300 },
  );
}

/**
 * Drop the cached build↔container grouping for the given projects — the ONE
 * invalidation an IDE-build write (create / re-parent / delete) calls, so "which
 * Evermind does this project read" and "which Everminds does it teach" follow the
 * write instead of lagging it. Pass every container the write touched (old AND new)
 * plus the build's storage project.
 */
export async function invalidateEvermindGrouping(
  env: Env,
  tenantId: number,
  projectIds: ReadonlyArray<number | null | undefined>,
): Promise<void> {
  const ids = [...new Set(projectIds.filter((p): p is number => Number.isInteger(p) && (p as number) > 0))];
  await Promise.all(ids.flatMap((pid) => [
    invalidateCached(env, buildsUnderKey(tenantId, pid)),
    invalidateCached(env, containerOfKey(tenantId, pid)),
    invalidateCached(env, targetChildrenKey(tenantId, pid)),
  ]));
}

/**
 * Resolve the project whose Evermind a READ surface bound to `projectId` should show —
 * THE one answer to "which Evermind is this project's", shared by the head badge, the
 * chat's recall, the console, memory-first answering and the inference pin, so no two
 * surfaces can name different models (or versions) for the same project.
 *
 * Precedence:
 *  1. A container project that groups a SEEDED dedicated Evermind build reads that
 *     build's model (the newest, when there are several). That build is the project's
 *     Evermind — it is what the Evermind view opens — even when the container also
 *     carries an auto-provisioned default head of its own. Reading the container's own
 *     head instead had the chat recalling from "v115" while the Evermind view showed
 *     the build at "v10217".
 *  2. Otherwise the project's OWN seeded Evermind (so per-build Everminds keep working).
 *  3. Otherwise, for an IDE build with none of its own (video, voice, designer,
 *     finetune…), the Evermind of the container project it was created under.
 * A project with none of these resolves to itself.
 *
 * Read-path only — {@link resolveEvermindTargets} and the WRITE/fan-out paths keep
 * exact-id semantics so a contribution never silently lands on the wrong project.
 */
export async function resolveEffectiveEvermindProjectId(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<number> {
  if (!Number.isInteger(projectId) || projectId <= 0) return projectId;
  // Sequential on purpose: the first seeded build wins, and every head read is a
  // version-token cache hit once warm.
  for (const buildId of await evermindBuildsUnder(env, db, tenantId, projectId)) {
    if ((await getProjectEvermindHead(env, db, tenantId, buildId)).version > 0) return buildId;
  }
  const own = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (own.version > 0) return projectId;
  const containerId = await getOrSetCached(
    env,
    containerOfKey(tenantId, projectId),
    async () => {
      const [row] = await db
        .select({ cid: ideProjects.containerProjectId })
        .from(ideProjects)
        .where(and(eq(ideProjects.tenantId, tenantId), eq(ideProjects.storageProjectId, projectId)))
        .limit(1);
      // `0` is the "no container" sentinel — getOrSetCached can't cache `undefined`.
      return Number.isInteger(row?.cid) && (row!.cid as number) > 0 ? (row!.cid as number) : 0;
    },
    { kvTtlSeconds: 60 },
  );
  return containerId > 0 ? containerId : projectId;
}

/**
 * Resolve ALL Evermind heads a surface bound to `projectId` should target — the ONE
 * place "which Evermind(s)" is decided, so every surface (learn, inference, panel)
 * agrees instead of each assuming a single head. Structural model (there is no
 * assignment table): a container project groups many IDE builds
 * (`ide_projects.container_project_id`); each build's `storage_project_id` is its own
 * `projects` row carrying its own `project_evermind`. So the target set = the project
 * ITSELF plus the storage projects of the IDE builds grouped under it. Returns EVERY
 * candidate head — including unseeded (`version:0`) — so callers can both contribute to
 * the live ones AND report the skipped ones BY ID for triage. Deduped by projectId.
 * The child-grouping lookup is briefly cached; each head read is version-token cached
 * (always fresh). Empty for an invalid project.
 */
export async function resolveEvermindTargets(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<ProjectEvermindHead[]> {
  if (!Number.isInteger(projectId) || projectId <= 0) return [];
  const childIds = await getOrSetCached(
    env,
    targetChildrenKey(tenantId, projectId),
    async () => {
      const rows = await db
        .select({ sid: ideProjects.storageProjectId })
        .from(ideProjects)
        .where(and(eq(ideProjects.tenantId, tenantId), eq(ideProjects.containerProjectId, projectId)));
      return rows.map((r) => r.sid).filter((n): n is number => Number.isInteger(n) && n > 0);
    },
    { kvTtlSeconds: 60 },
  );
  const ids = [...new Set<number>([projectId, ...childIds])];
  // Sequential (not Promise.all) for a deterministic, ordered result — each head read
  // is version-token cached (L1 Map + L2 KV), so the cost is a Map hit once warm and the
  // target count is bounded by a project's IDE builds. Order = [self, …builds].
  const heads: ProjectEvermindHead[] = [];
  for (const pid of ids) heads.push(await getProjectEvermindHead(env, db, tenantId, pid));
  return heads;
}

/** Is this head a LIVE learning target — seeded (has a base model) AND connected
 *  (not frozen/read-only)? The ONE predicate every fan-out shares, so "which Everminds
 *  actually receive a contribution" is defined in a single place. */
export function isLiveLearnTarget(head: ProjectEvermindHead): boolean {
  return head.version >= 1 && head.mode === 'connected';
}

/** One target that received a contribution in a fan-out. */
export interface EvermindContribution {
  projectId: number;
  ref: string | null;
  version: number;
  name: string;
}

/**
 * Contribute `text` to EVERY live Evermind a surface bound to `projectId` targets
 * (self + IDE builds; see {@link resolveEvermindTargets}) — the ONE learn fan-out every
 * NON-chat surface uses (cloud engine, on-prem runner, any run that produces a learnable
 * exemplar). The chat learn gate ({@link import('../brain/brainEvermindLearning')}) uses
 * the same resolver + {@link isLiveLearnTarget} predicate to compute its per-target
 * outcome, so all surfaces agree on which Everminds learn. Best-effort per target; a
 * single coordinator failure never blocks the others. Returns the targets contributed to
 * (for reporting / provenance). No-op on empty/short text.
 */
export async function contributeTextToProjectEverminds(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  text: string,
  weight?: number,
  prompt?: string | null,
  /** Provenance, forwarded verbatim to every target so a fan-out to a project's IDE
   *  builds records the same source chat on each. */
  opts: { chatId?: number | null } = {},
): Promise<EvermindContribution[]> {
  if ((text ?? '').trim().length < 20) return [];
  const targets = (await resolveEvermindTargets(env, db, tenantId, projectId)).filter(isLiveLearnTarget);
  await Promise.all(
    targets.map((h) =>
      dispatchProjectEvermindLearnText(env, tenantId, h.projectId, text, weight, prompt, opts).catch((error) => { /* per-target best-effort */ 
        reportCaughtError(error, { source: "application/llm/projectEvermind.ts", operation: "contributeTextToProjectEverminds" });
      }),
    ),
  );
  return targets.map((h) => ({ projectId: h.projectId, ref: h.ref, version: h.version, name: h.name }));
}

/** Minimal R2 slice we use for writing model versions (keeps this mockable). */
export interface ArtifactWriteStore {
  put(key: string, value: ArrayBuffer | string): Promise<unknown>;
}

/**
 * Write a model version's two objects (model.evermind + tokenizer.json) to R2 at
 * the immutable per-version ref. Pure R2 IO — the caller owns the DB version bump
 * (so the row only advances once the bytes are durably written).
 */
export async function putProjectEvermindVersion(
  store: ArtifactWriteStore,
  tenantId: number,
  projectId: number,
  version: number,
  modelBlob: ArrayBuffer,
  tokenizer: { vocab: Record<string, number>; merges: string[] },
): Promise<string> {
  const ref = projectEvermindRef(tenantId, projectId, version);
  await store.put(`${ref}/model.evermind`, modelBlob);
  await store.put(`${ref}/tokenizer.json`, JSON.stringify({ vocab: tokenizer.vocab, merges: tokenizer.merges }));
  return ref;
}

/**
 * Seed a project's base model (version 1) from a published `.evermind` blob +
 * tokenizer. Idempotent-ish: if a row already exists at version ≥ 1 it is left
 * untouched and the existing head returned (seeding twice is a no-op, not a
 * clobber). Used by the publish/clone flow that promotes a trained model into a
 * project's learnable base.
 */
export async function seedProjectEvermind(
  env: Env,
  db: Db,
  store: ArtifactWriteStore,
  params: {
    tenantId: number;
    projectId: number;
    name?: string;
    modelBlob: ArrayBuffer;
    tokenizer: { vocab: Record<string, number>; merges: string[] };
  },
): Promise<ProjectEvermindHead> {
  const { tenantId, projectId } = params;
  const existing = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (existing.version >= 1) return existing;

  await putProjectEvermindVersion(store, tenantId, projectId, 1, params.modelBlob, params.tokenizer);

  const name = params.name?.trim() || 'Project Evermind';
  // Advance an existing version-0 row to 1; if none exists, insert. The insert's
  // onConflictDoNothing covers a concurrent seeder that won the race (its bytes
  // are identical-shaped base weights, so either winner is correct).
  const advanced = await db
    .update(projectEvermind)
    .set({ version: 1, name, updatedAt: new Date() })
    .where(and(
      eq(projectEvermind.tenantId, tenantId),
      eq(projectEvermind.projectId, projectId),
      eq(projectEvermind.version, 0),
    ))
    .returning({ id: projectEvermind.id });
  if (advanced.length === 0) {
    await db
      .insert(projectEvermind)
      .values({ tenantId, projectId, name, version: 1, mode: 'connected', contributions: 0 })
      .onConflictDoNothing({ target: [projectEvermind.tenantId, projectEvermind.projectId] });
  }

  await invalidateProjectEvermindHead(env, tenantId, projectId);
  return getProjectEvermindHead(env, db, tenantId, projectId);
}

/**
 * REPLACE a project's Evermind weights with a fresh base, as a NEW version.
 *
 * {@link seedProjectEvermind} deliberately refuses to clobber an existing head (seeding
 * twice must not destroy a trained model), which left exactly one situation with no
 * remedy in the product: a head that trained itself into gibberish. It could be
 * quarantined but never repaired — "retrain or re-seed" was an operator action with no
 * door in the UI or the API. This is that door.
 *
 * It writes the new bytes at `version + 1` rather than overwriting v1, because every
 * ref is immutable and cached per-isolate by ref: reusing a version would leave live
 * isolates serving the OLD weights from memo. Advancing preserves the audit trail too —
 * the bad version's artifacts stay in R2 for post-mortem.
 *
 * Inference is left OFF and quarantine bookkeeping cleared: a fresh base has never
 * passed a coherence probe, so it must be re-promoted deliberately (through the same
 * benchmark gate as any other enable). Learning history (the coordinator's ring) is
 * untouched — the knowledge is not the problem, the weights are.
 */
export async function reseedProjectEvermind(
  env: Env,
  db: Db,
  store: ArtifactWriteStore,
  params: {
    tenantId: number;
    projectId: number;
    name?: string;
    modelBlob: ArrayBuffer;
    tokenizer: { vocab: Record<string, number>; merges: string[] };
  },
): Promise<ProjectEvermindHead> {
  const { tenantId, projectId } = params;
  const existing = await getProjectEvermindHead(env, db, tenantId, projectId);
  // Never seeded → this is an ordinary seed; reuse the one seeding implementation.
  if (existing.version < 1) {
    return seedProjectEvermind(env, db, store, params);
  }

  const nextVersion = existing.version + 1;
  await putProjectEvermindVersion(store, tenantId, projectId, nextVersion, params.modelBlob, params.tokenizer);

  await db
    .update(projectEvermind)
    .set({
      version: nextVersion,
      ...(params.name?.trim() ? { name: params.name.trim() } : {}),
      // A replaced base has proven nothing yet — it must re-earn the right to serve.
      inferenceEnabled: false,
      serveFailureStreak: 0,
      quarantinedAt: null,
      quarantineReason: null,
      updatedAt: new Date(),
    })
    .where(and(
      eq(projectEvermind.tenantId, tenantId),
      eq(projectEvermind.projectId, projectId),
      // Forward-only, same guard as a merge: a concurrent merge that already advanced
      // past us wins rather than being rolled back.
      sql`${projectEvermind.version} < ${nextVersion}`,
    ));

  await invalidateProjectEvermindHead(env, tenantId, projectId);
  return getProjectEvermindHead(env, db, tenantId, projectId);
}

/**
 * A tiny generic corpus the DEFAULT project Evermind's byte-BPE tokenizer trains
 * on so it can round-trip code + English out of the box (the base vocab always
 * covers all 256 bytes, so any input is representable regardless). Small on
 * purpose — this is a learnable STARTER substrate that the project's runs then
 * adapt, not a pretrained frontier model.
 */
const DEFAULT_EVERMIND_CORPUS = [
  'function build(project) { return project.tasks.map(t => t.done); }',
  'const value = await fetch(url).then(r => r.json());',
  'export interface Config { name: string; version: number; }',
  'The agent reviews the change, runs the tests, and opens a pull request.',
  'if (error) { logger.warn(error.message); return null; }',
  'class Service { constructor(private readonly repo: Repository) {} }',
  'Summarize the run, list the files touched, and note any follow-ups.',
].join('\n');

/**
 * Generate a fresh DEFAULT base Evermind (a small randomly-initialised EvermindLM
 * + a self-contained byte-BPE tokenizer trained on {@link DEFAULT_EVERMIND_CORPUS}).
 * This is what every project gets so it ALWAYS has a model to run/learn/edit even
 * when the manager never seeds one from a published Studio model. Pure compute —
 * the caller writes the bytes.
 */
export function generateDefaultEvermindBase(): { modelBlob: ArrayBuffer; tokenizer: { vocab: Record<string, number>; merges: string[] } } {
  const tok = new BPETokenizer();
  tok.train(DEFAULT_EVERMIND_CORPUS);
  const lm = new EvermindLM({ vocabSize: tok.vocabSize });
  const pkg = EvermindModelPackage.fromLM(lm, {
    name: 'Project Evermind (starter)',
    version: '1',
    card: {
      description: 'Default starter Evermind — a small self-learning base that adapts to this project as its agents run.',
      trainingSummary: 'Randomly initialised EvermindLM with a byte-BPE tokenizer; learns from project runs.',
      license: 'proprietary',
      tags: ['evermind', 'starter', 'project'],
    },
  });
  const vocab = Object.fromEntries(tok.vocab) as Record<string, number>;
  const merges = [...tok.merges.entries()].sort((a, b) => a[1] - b[1]).map(([m]) => m);
  return { modelBlob: pkg.toBlob(), tokenizer: { vocab, merges } };
}

/**
 * Ensure a project has a base Evermind: if it's already seeded (version ≥ 1) this
 * is a no-op returning the current head; otherwise it seeds a freshly-generated
 * DEFAULT base ({@link generateDefaultEvermindBase}) as version 1. Idempotent and
 * safe under concurrency (seedProjectEvermind's onConflictDoNothing). Inference
 * stays OFF by default — a starter base is a learnable substrate, not something to
 * silently run agents on until the manager opts in.
 */
export async function ensureProjectEvermindSeeded(
  env: Env,
  db: Db,
  store: ArtifactWriteStore,
  tenantId: number,
  projectId: number,
  name?: string,
): Promise<ProjectEvermindHead> {
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (head.version >= 1) return head;
  const { modelBlob, tokenizer } = generateDefaultEvermindBase();
  return seedProjectEvermind(env, db, store, { tenantId, projectId, ...(name ? { name } : {}), modelBlob, tokenizer });
}

/**
 * Best-effort default-Evermind provisioning for the project-creation paths. Never
 * throws and never blocks project creation on failure — a project without R2 or a
 * transient error just has no starter model yet (the manager can seed later). Kept
 * as a thin wrapper so every create route calls ONE thing.
 */
export async function provisionDefaultProjectEvermind(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  name?: string,
): Promise<void> {
  try {
    if (!env.UPLOADS) return; // no artifact storage → nothing to seed
    await ensureProjectEvermindSeeded(env, db, env.UPLOADS, tenantId, projectId, name);
  } catch (error) {
    /* best-effort: project creation must succeed even if seeding fails */
  
    reportCaughtError(error, { source: "application/llm/projectEvermind.ts", operation: "provisionDefaultProjectEvermind" });
  }
}

/**
 * Record a merge the coordinator just wrote to R2: advance the DB version to
 * `newVersion`, increment contributions, stamp last_learned_at, and bump the
 * head cache. The R2 bytes for `newVersion` MUST already be durable. Guarded so
 * it only advances forward (a late/duplicate merge can't roll the head back).
 */
export async function recordProjectEvermindMerge(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  newVersion: number,
  mergedCount: number,
): Promise<void> {
  await db
    .update(projectEvermind)
    .set({
      version: newVersion,
      contributions: sql`${projectEvermind.contributions} + ${mergedCount}`,
      lastLearnedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(
      eq(projectEvermind.tenantId, tenantId),
      eq(projectEvermind.projectId, projectId),
      // forward-only: ignore a stale merge that races behind a newer head
      sql`${projectEvermind.version} < ${newVersion}`,
    ));
  await invalidateProjectEvermindHead(env, tenantId, projectId);
}

/**
 * Model-pin prefix that targets a project's CURRENT Evermind version. A caller
 * pins `project_evermind:<projectId>` and the gateway expands it to the concrete
 * `evermind/<ref>` of the head version at run time — so each run transparently
 * picks up the latest learned model (pull-on-boundary via immutable per-version
 * refs + the per-isolate model cache).
 */
export const PROJECT_EVERMIND_MODEL_PREFIX = 'project_evermind:';

/**
 * Expand a `project_evermind:<projectId>` model pin into the concrete
 * `evermind/<ref>` for the project's current head. Returns:
 *   - `evermind/<ref>` when seeded AND the project opted into inference,
 *   - undefined when the pin is malformed, unseeded, or inference is OFF (caller
 *     then falls back to the plan default rather than 500ing).
 * Gated on `inferenceEnabled` — the SAME opt-in {@link resolveProjectInferenceModel}
 * uses — so the manager's toggle is the single source of truth and a hand-crafted
 * pin can't run a project's agents on its Evermind against that setting.
 * Any non-matching model string returns `passthrough` unchanged.
 */
export async function resolveProjectEvermindModelPin(
  env: Env,
  db: Db,
  tenantId: number,
  model: string,
  /** `purpose: 'coding'` applies the coding-quality gate (see {@link resolveProjectInferenceModel}). */
  opts: { purpose?: 'coding' } = {},
): Promise<{ matched: boolean; model: string | undefined }> {
  if (!model.startsWith(PROJECT_EVERMIND_MODEL_PREFIX)) return { matched: false, model };
  const projectId = Number(model.slice(PROJECT_EVERMIND_MODEL_PREFIX.length).trim());
  if (!Number.isInteger(projectId) || projectId <= 0) return { matched: true, model: undefined };
  const resolved = await resolveProjectInferenceModel(env, db, tenantId, projectId, opts);
  return { matched: true, model: resolved };
}

/**
 * Consumer emitter (the other half of the pin). Resolve the inference model for a
 * project run: when the project opted into running on its Evermind (`inferenceEnabled`)
 * AND a base is seeded, returns the concrete `evermind/<ref>` of the CURRENT head so
 * the caller can hard-pin it (pull-on-boundary via the immutable per-version ref).
 * Returns undefined when inference is off or the model isn't seeded — the caller
 * then keeps its normal model selection (plan default), so this is safe to call on
 * every run. Cached through {@link getProjectEvermindHead}.
 */
export async function resolveProjectInferenceModel(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  /**
   * `purpose: 'coding'` — the turn is a CODING turn (an agent task run, an IDE/VS Code
   * completion). Such a turn additionally needs the coding-quality gate open
   * ({@link evermindQualifiesForCoding}: a recorded coding eval ≥ 90% of the frontier
   * baseline for THIS head version). Closed → undefined, so the caller keeps its normal
   * model — the same graceful fallback as inference being off. Operator decision
   * 2026-09-12.
   */
  opts: { purpose?: 'coding' } = {},
): Promise<string | undefined> {
  if (!Number.isInteger(projectId) || projectId <= 0) return undefined;
  // The head this project actually reads — the same one its console, head badge and
  // recall show — so the inference toggle the operator sees is the one that decides.
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  const head = await getProjectEvermindHead(env, db, tenantId, effectiveId);
  if (!head.inferenceEnabled || !head.ref) return undefined;
  if (opts.purpose === 'coding' && !evermindQualifiesForCoding(head).qualified) return undefined;
  return `evermind/${head.ref}`;
}

/** After this many CONSECUTIVE incoherent serves, a head auto-quarantines: inference
 *  is force-disabled so it stops answering users in gibberish (and wasting an SSM call
 *  every turn). A single bad turn is noise; a streak is a broken head. */
export const QUARANTINE_FAILURE_STREAK = 3;

/** Outcome of a benchmark-gated enable attempt. `ok:false` carries WHY so the route
 *  (and UI) can tell the operator the head isn't fit to serve yet. */
export type SetInferenceResult =
  | { ok: true; inferenceEnabled: boolean }
  | { ok: false; reason: 'not_ready'; readiness: EvermindServeReadiness };

/** A head's fitness-to-serve verdict from generating probe samples and scoring them.
 *  Structurally the runtime's assessment — aliased (not re-declared) so the probe
 *  samples' failure reasons reach the UI without the two shapes drifting. */
export type EvermindServeReadiness = EvermindCoherenceAssessment;

/**
 * Toggle the opt-in inference consumer flag. Bumps the head cache.
 *
 * ENABLING is BENCHMARK-GATED: when `assessReadiness` is provided (the route wires
 * it from the R2 store), a head may only be promoted to serve if it passes the
 * coherence probe — this is the fix for "a degraded head got marked inference-enabled
 * and answered users in gibberish". A ready head (or an enable with no assessor, e.g.
 * tests) is promoted AND its quarantine state is cleared (fresh start). DISABLING is
 * always allowed and also clears quarantine bookkeeping.
 */
export async function setProjectEvermindInference(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  enabled: boolean,
  opts?: { assessReadiness?: (ref: string) => Promise<EvermindServeReadiness> },
): Promise<SetInferenceResult> {
  if (enabled && opts?.assessReadiness) {
    const head = await getProjectEvermindHead(env, db, tenantId, projectId);
    if (head.ref) {
      const readiness = await opts.assessReadiness(head.ref);
      if (!readiness.ready) return { ok: false, reason: 'not_ready', readiness };
    }
  }
  await db
    .update(projectEvermind)
    .set(
      enabled
        // Promote to serve AND wipe the quarantine slate (streak + flags) so a
        // re-enabled head starts clean.
        ? { inferenceEnabled: true, serveFailureStreak: 0, quarantinedAt: null, quarantineReason: null, updatedAt: new Date() }
        : { inferenceEnabled: false, serveFailureStreak: 0, quarantinedAt: null, quarantineReason: null, updatedAt: new Date() },
    )
    .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)));
  await invalidateProjectEvermindHead(env, tenantId, projectId);
  return { ok: true, inferenceEnabled: enabled };
}

/**
 * Record the coherence outcome of ONE Evermind serve, driving auto-quarantine. A
 * coherent serve resets the failure streak; an incoherent one increments it, and
 * once it reaches {@link QUARANTINE_FAILURE_STREAK} the head is force-disabled
 * (`inferenceEnabled=false`) with a reason, so a broken head stops serving instead
 * of emitting gibberish every turn. Best-effort and self-contained: never throws,
 * so it can sit on the serve path. Only writes when there is a change to persist
 * (a coherent serve on an already-zero streak is a no-op — no hot-path write).
 */
export async function recordEvermindServeOutcome(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  coherent: boolean,
): Promise<void> {
  if (!Number.isInteger(projectId) || projectId <= 0) return;
  const where = and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId));

  if (coherent) {
    // Reset the streak — but only if it's non-zero, so the happy path stays write-free.
    const updated = await db
      .update(projectEvermind)
      .set({ serveFailureStreak: 0 })
      .where(and(where, sql`${projectEvermind.serveFailureStreak} <> 0`))
      .returning({ id: projectEvermind.id })
      .catch(() => [] as Array<{ id: string }>);
    if (updated.length > 0) await invalidateProjectEvermindHead(env, tenantId, projectId);
    return;
  }

  // Incoherent: atomically bump the streak and read the new value.
  const [row] = await db
    .update(projectEvermind)
    .set({ serveFailureStreak: sql`${projectEvermind.serveFailureStreak} + 1` })
    .where(where)
    .returning({ streak: projectEvermind.serveFailureStreak })
    .catch(() => [] as Array<{ streak: number }>);
  if (!row) return;

  if (row.streak >= QUARANTINE_FAILURE_STREAK) {
    await quarantineProjectEvermind(
      env, db, tenantId, projectId,
      `Auto-quarantined after ${row.streak} consecutive incoherent replies — the model is producing gibberish. Retrain/re-seed and re-enable, or set a frontier teacher.`,
    );
  }
  await invalidateProjectEvermindHead(env, tenantId, projectId);
}

/**
 * Force a head OUT of service: disable inference and stamp the operator-facing reason.
 * The ONE place quarantine is written, shared by both detectors — the serve-path
 * failure streak ({@link recordEvermindServeOutcome}) and the post-merge fitness
 * re-benchmark in the learning coordinator — so "how a head is taken out of service"
 * cannot drift between them. Best-effort: never throws (it sits on background paths).
 */
export async function quarantineProjectEvermind(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  reason: string,
): Promise<void> {
  await db
    .update(projectEvermind)
    .set({
      inferenceEnabled: false,
      quarantinedAt: new Date(),
      quarantineReason: reason,
      updatedAt: new Date(),
    })
    .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)))
    .catch((error) => { /* best-effort */ 
      reportCaughtError(error, { source: "application/llm/projectEvermind.ts", operation: "quarantineProjectEvermind" });
    });
  await invalidateProjectEvermindHead(env, tenantId, projectId).catch((error) => { /* best-effort */ 
    reportCaughtError(error, { source: "application/llm/projectEvermind.ts", operation: "quarantineProjectEvermind" });
  });
}

/**
 * Pin (or clear) the frontier-LLM TEACHER for a project's Evermind. A non-empty
 * `model` (any gateway model id — Opus, Mistral, GLM, …) makes the coordinator
 * distill: each run adapts the SSM on that model's exemplar instead of raw text.
 * `null`/empty clears it (self-learning on raw text only). Bumps the head cache so
 * the coordinator's next alarm reads the new teacher. Idempotent.
 */
export async function setProjectEvermindTeacher(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  model: string | null,
): Promise<void> {
  const teacherModel = model && model.trim() ? model.trim() : null;
  await db
    .update(projectEvermind)
    .set({ teacherModel, updatedAt: new Date() })
    .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)));
  await invalidateProjectEvermindHead(env, tenantId, projectId);
}

/** Durable Object instance name for a project's coordinator (single writer). */
export function coordinatorName(tenantId: number, projectId: number): string {
  return `proj:${tenantId}:${projectId}`;
}

/** Resolve the coordinator DO stub for a project, or null when the binding is unset.
 *  Exported for the sibling dispatchers (e.g. `evermindDeltaDispatch`) so the ONE
 *  binding lookup is shared rather than re-derived per door. */
export function coordinatorStub(env: Env, tenantId: number, projectId: number): DurableObjectStub | null {
  const ns = env.PROJECT_EVERMIND;
  if (!ns) return null;
  return ns.get(ns.idFromName(coordinatorName(tenantId, projectId)));
}

export interface LearnDispatchResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}

/**
 * The UNIFIED producer entry point: push RAW RUN TEXT to a project's coordinator.
 * The coordinator (single writer) adapts the base on the text and merges the delta
 * IN ITS ALARM — off the request path — so every surface (IDE, cloud, on-prem) is a
 * cheap text-poster and none pays training CPU on its own request/tick. This is why
 * the cloud finalize (a CF Worker/DO with a tight CPU budget) can contribute at all.
 * Best-effort: no-op (503) when the coordinator binding is unset; the DO gates
 * seeded/frozen itself.
 */
export async function dispatchProjectEvermindLearnText(
  env: Env,
  tenantId: number,
  projectId: number,
  text: string,
  weight?: number,
  prompt?: string | null,
  /** Provenance for the contribution. An options bag rather than a seventh positional:
   *  only the Brain chat path has a `chatId`, and the other five producers (agent runs,
   *  incident post-mortems, analyzer corrections, imports) legitimately have none. */
  opts: { chatId?: number | null } = {},
): Promise<LearnDispatchResult> {
  // Teach the ANSWER, never the working-out. Every producer funnels through here, so
  // this is the one place that has to know that a frontier turn can carry a `<think>`
  // block — and adapting the head on deliberation, often truncated mid-sentence by the
  // 8k cap below, is what filled a project's recall ring with half-thoughts.
  const trimmed = stripReasoningScratchpad(text ?? '');
  if (trimmed.length < 20) {
    return {
      ok: false,
      status: 400,
      body: { error: trimmed.length === 0 && (text ?? '').trim().length >= 20 ? 'nothing to learn — the turn was reasoning scratchpad with no answer' : 'text too short' },
    };
  }
  const promptTrimmed = (prompt ?? '').trim();
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return { ok: false, status: 503, body: { error: 'concurrent learning not configured (no coordinator binding)' } };
  const res = await stub.fetch('https://coordinator/learn-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantId,
      projectId,
      text: trimmed.slice(0, 8000),
      ...(promptTrimmed ? { prompt: promptTrimmed.slice(0, 8000) } : {}),
      ...(weight != null ? { weight } : {}),
      ...(opts.chatId != null ? { chatId: opts.chatId } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}

/** One inspectable contribution the coordinator merged (mirrors the DO's RecentEntry). */
export interface ProjectEvermindRecentEntry {
  /** Stable unique id — targets a specific learned memory (e.g. Validate highlight).
   *  Backfilled from `at` for legacy ring entries written before ids were stamped. */
  id: number;
  kind: 'text' | 'delta';
  version: number;
  at: number;
  weight: number;
  /** True when this contribution's weights were fitted into the merge — i.e. it moved
   *  the neocortex. Absent on rows written before the flag existed (all of which were
   *  fitted), so read it as `fitted !== false`. */
  fitted?: boolean;
  prompt?: string;
  /** Absent when a pinned teacher failed on a teach-a-task — see `skipReason`. */
  text?: string;
  /** True when a frontier teacher shaped what was learned (text-path only). */
  distilled?: boolean;
  /** The frontier model that distilled this entry (present when `distilled`). */
  teacherModel?: string;
  /** Why distillation did NOT happen, so a broken teacher is visible in the console.
   *  {@link RecordedSkipReason}: the live teacher reasons plus the backfill buckets. */
  skipReason?: RecordedSkipReason;
  /** Operator-facing detail behind `skipReason` (HTTP status, exception message). */
  skipDetail?: string;
  /** The pinned teacher model that failed (present on a distillation fault). */
  attemptedTeacherModel?: string;
  /** The Brain chat that contributed this memory, when one did. Mirrors the DO's
   *  `RecentEntry.chatId`; absent means project-wide, never "no chat". */
  chatId?: number;
}

/** One measured training run the coordinator recorded (mirrors the DO's TrainingPoint).
 *  The real signal behind a version bump: mean loss + how far the neocortex moved. */
export interface ProjectEvermindTrainingPoint {
  version: number;
  at: number;
  /** Mean next-token loss across the adaptations folded into this version. */
  loss: number;
  /** Training sequences fed to the trainer this merge. */
  seqs: number;
  /** Distinct neocortex weights the merge changed. */
  moved: number;
  /** L2 norm of the weight movement base→merged. */
  deltaNorm: number;
  /** Contributions folded into this version. */
  merged: number;
}

/** The latest automatic regression check (mirrors the DO's EvalPoint): the PREVIOUS vs
 *  MERGED model scored on the same held-out set of prior taught examples. */
export interface ProjectEvermindEvalPoint {
  version: number;
  at: number;
  /** Mean held-out loss of the previous version's model. */
  baseLoss: number;
  /** Mean held-out loss of the merged (new) version's model. */
  newLoss: number;
  /** baseLoss - newLoss (positive = improved / retained on prior tasks, negative = regressed). */
  delta: number;
  /** How many held-out examples were scored. */
  evalSize: number;
}

/** The coordinator's live learning snapshot: queued count + recent merged contributions. */
export interface ProjectEvermindActivity {
  pending: number;
  recent: ProjectEvermindRecentEntry[];
  /** Per-version training telemetry (newest first) — loss + weight movement. */
  training: ProjectEvermindTrainingPoint[];
  /** The latest pre/post regression check, or null until a merge had a held-out set. */
  eval: ProjectEvermindEvalPoint | null;
  /** How many memories the coordinator holds IN TOTAL — `recent` is one page of them.
   *  Lets a surface say "24 of 812" instead of implying 24 is all there is. */
  total: number;
  /** Cursor for the next (older) page, or null at the end of the history. */
  nextBefore: number | null;
}

/**
 * Read the project coordinator's live learning activity (pending queue depth +
 * the recent-contributions ring). Read-only — never triggers a merge. Degrades to
 * an empty snapshot when the coordinator binding is unset or the DO has no state
 * yet, so a caller can always render the panel.
 */
const EMPTY_ACTIVITY: ProjectEvermindActivity = { pending: 0, recent: [], training: [], eval: null, total: 0, nextBefore: null };

export async function getProjectEvermindActivity(
  env: Env,
  tenantId: number,
  projectId: number,
  page: { limit?: number; before?: number } = {},
): Promise<ProjectEvermindActivity> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return EMPTY_ACTIVITY;
  try {
    const url = new URL('https://coordinator/recent');
    if (page.limit !== undefined) url.searchParams.set('limit', String(page.limit));
    if (page.before !== undefined) url.searchParams.set('before', String(page.before));
    const res = await stub.fetch(url.toString());
    if (!res.ok) return EMPTY_ACTIVITY;
    const body = (await res.json().catch(() => ({}))) as Partial<ProjectEvermindActivity>;
    // Backfill a stable id for legacy ring entries written before ids were stamped,
    // so every entry the console sees can be targeted (Validate highlight / detail).
    const recent = Array.isArray(body.recent)
      ? body.recent.map((e) => ({ ...e, id: typeof e.id === 'number' ? e.id : e.at }))
      : [];
    // `training`/`eval` are absent from rings written before those shipped — degrade to
    // empty/null so an older project simply shows no training readout / no delta yet.
    const training = Array.isArray(body.training) ? body.training : [];
    const evalPoint = body.eval && typeof body.eval.delta === 'number' ? body.eval : null;
    return {
      pending: typeof body.pending === 'number' ? body.pending : 0,
      recent,
      training,
      eval: evalPoint,
      // A coordinator that predates paging reports neither; `recent.length` is then
      // the whole truth it has, and no cursor means "do not ask for another page".
      total: typeof body.total === 'number' ? body.total : recent.length,
      nextBefore: typeof body.nextBefore === 'number' ? body.nextBefore : null,
    };
  } catch {
    return EMPTY_ACTIVITY;
  }
}

/**
 * How a single enqueued contribution ended up. `pending` is transient; `merged` and
 * `dropped` are terminal, so a poller has a defined stopping condition.
 */
export type ProjectEvermindContributionState = 'pending' | 'merged' | 'dropped' | 'unknown';

/**
 * The status of ONE contribution, from enqueue through to what the merge made of it.
 *
 * The provenance fields are the RING'S, verbatim — the surface that renders this grades
 * it with the same `evermindLearnedStatus` it grades the Learnings list with, so a
 * teach's outcome and the same memory's row in the history can never disagree. A
 * teacher fault is a `merged` row carrying a `skipReason`: the contribution DID learn,
 * un-distilled, which is exactly what the ring records.
 */
export interface ProjectEvermindContributionStatus {
  contributionId: number;
  state: ProjectEvermindContributionState;
  /** 'text' = a run/exemplar — the only value written today. 'delta' (a pre-diffed
   *  weight delta pushed through `/learn` by an on-prem runner that ran the fit itself). Absent when unknown. */
  kind?: 'text' | 'delta';
  /** The version this contribution merged INTO (present only when `merged`). */
  version?: number;
  /** True when a frontier teacher shaped what was learned. */
  distilled?: boolean;
  /** The frontier model that distilled it (present when `distilled`). */
  teacherModel?: string;
  /** Why distillation did NOT happen — a broken teacher, made visible. */
  skipReason?: RecordedSkipReason;
  /** Operator-facing detail behind `skipReason` (HTTP status, exception message). */
  skipDetail?: string;
  /** The pinned teacher that failed (present on a distillation fault). */
  attemptedTeacherModel?: string;
}

/**
 * Read one contribution's status from the coordinator.
 *
 * Read-through cached, keyed on the per-project version token: a merge is the only
 * thing that can move a contribution off `pending`, and a merge bumps that token
 * (`recordProjectEvermindMerge`), so the cache is invalidated at precisely the moment
 * the answer changes. The short KV TTL on top covers the one transition the token does
 * NOT bump — a contribution consumed by a merge that produced no memory at all — so a
 * poller can never be pinned to a stale `pending` indefinitely.
 *
 * Degrades to `unknown` when the coordinator binding is unset, so a caller can always
 * render (and stop polling) rather than retrying against a door that does not exist.
 */
export async function getProjectEvermindContributionStatus(
  env: Env,
  tenantId: number,
  projectId: number,
  contributionId: number,
): Promise<ProjectEvermindContributionStatus> {
  const id = Math.trunc(contributionId);
  if (!Number.isFinite(id) || id <= 0) return { contributionId: 0, state: 'unknown' };
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:contrib-status:${tenantId}:${projectId}:${id}:v:${token}`,
    async (): Promise<ProjectEvermindContributionStatus> => {
      const stub = coordinatorStub(env, tenantId, projectId);
      if (!stub) return { contributionId: id, state: 'unknown' };
      try {
        const url = new URL('https://coordinator/contribution');
        url.searchParams.set('id', String(id));
        const res = await stub.fetch(url.toString());
        if (!res.ok) return { contributionId: id, state: 'unknown' };
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        const state = body['status'];
        if (state !== 'pending' && state !== 'merged' && state !== 'dropped') {
          return { contributionId: id, state: 'unknown' };
        }
        const str = (k: string): string | undefined => (typeof body[k] === 'string' ? (body[k] as string) : undefined);
        return {
          contributionId: id,
          state,
          ...(body['kind'] === 'text' || body['kind'] === 'delta' ? { kind: body['kind'] } : {}),
          ...(typeof body['version'] === 'number' ? { version: body['version'] as number } : {}),
          ...(typeof body['distilled'] === 'boolean' ? { distilled: body['distilled'] as boolean } : {}),
          ...(str('teacherModel') ? { teacherModel: str('teacherModel')! } : {}),
          ...(str('skipReason') ? { skipReason: str('skipReason') as RecordedSkipReason } : {}),
          ...(str('skipDetail') ? { skipDetail: str('skipDetail')! } : {}),
          ...(str('attemptedTeacherModel') ? { attemptedTeacherModel: str('attemptedTeacherModel')! } : {}),
        };
      } catch {
        return { contributionId: id, state: 'unknown' };
      }
    },
    { kvTtlSeconds: 5 },
  );
}

/**
 * Walk a project's ENTIRE learned-memory history, newest first, in coordinator-sized
 * pages, up to `max`.
 *
 * The audit surface reads this rather than `getProjectEvermindContributions().recent`,
 * which is one page. Deliberately NOT cached: it is an operator action on an unbounded
 * keyspace (a cache key would have to carry the cursor and would be evicted before it
 * was ever re-read), and the cached single-page snapshot is what the console already
 * polls.
 */
export async function listProjectEvermindMemories(
  env: Env,
  tenantId: number,
  projectId: number,
  opts: { max: number; pageSize?: number } = { max: 200 },
): Promise<{ memories: ProjectEvermindRecentEntry[]; total: number; truncated: boolean }> {
  const pageSize = Math.max(1, Math.min(opts.pageSize ?? 100, 200));
  const memories: ProjectEvermindRecentEntry[] = [];
  let before: number | undefined;
  let total = 0;
  for (;;) {
    const page = await getProjectEvermindActivity(env, tenantId, projectId, {
      limit: pageSize,
      ...(before !== undefined ? { before } : {}),
    });
    total = page.total;
    memories.push(...page.recent);
    if (page.nextBefore === null || page.recent.length === 0) return { memories, total, truncated: false };
    if (memories.length >= opts.max) return { memories: memories.slice(0, opts.max), total, truncated: true };
    before = page.nextBefore;
  }
}

/**
 * Force the coordinator to merge its queued contributions NOW ("Learn now" /
 * distill), instead of waiting out the debounce window. Returns how many merged +
 * the resulting version. No-op (503) when the coordinator binding is unset; the DO
 * gates seeded/frozen itself, so a frozen model simply merges nothing.
 */
/**
 * The project Evermind's current affective (limbic) state, computed by the ONE
 * limbic implementation (`@seanhogg/builderforce-memory-engine/limbic`) — the exact same "personality =
 * setpoints, limbic = dynamics" implementation the on-prem runtime and cloud engine
 * run (see [[limbic-system]]). Nothing is fabricated: the resting {@link setpoints}
 * come from the personality layer (neutral until a project carries a personality),
 * and {@link state} folds the project's real recent learning activity through the
 * amygdala/hypothalamus/thalamus/basal-ganglia dynamics. Powers the brain-map's
 * limbic-region charges + captions.
 */
export interface ProjectEvermindAffect {
  /** The 8-dim current affective state, grounded in recent activity. */
  state: LimbicState;
  /** The resting setpoints the dynamics relax toward (the personality layer). */
  setpoints: LimbicSetpoints;
  /** Thalamus attention gain (Yerkes–Dodson gate on the current arousal). */
  attentionGain: number;
  /** Basal-ganglia explore-vs-exploit bias derived from the current state. */
  exploreBias: number;
}

/**
 * Derive the project Evermind's current affective state from its recent merged
 * contributions. Starts at the personality setpoints (neutral when the project has
 * no personality) and, oldest→newest, relaxes toward them (homeostasis) then applies
 * each contribution as a "progress" learning event plus the task prompt's salience —
 * mirroring how the runtime's amygdala/thalamus appraise a run. Pure + cheap (folds
 * the bounded recent ring), so it runs inside the cached contributions read.
 */
export function computeProjectAffect(
  recent: ProjectEvermindRecentEntry[],
  restProfile?: PsychProfile,
): ProjectEvermindAffect {
  // The resting setpoints come from the project's aggregate temperament — the mean
  // personality of the agents assigned to it (see `loadProjectRestingProfile`) —
  // giving each project a REAL baseline instead of a shared neutral one. Wired through
  // `limbicSetpoints`, and falling back to the neutral baseline when no
  // contributing agent carries a personality (restProfile === undefined), so the brain
  // map is unchanged for a project with no psychometric signal.
  const setpoints = limbicSetpoints(limbicTraits(restProfile));
  let state: LimbicState = { ...setpoints };
  const ordered = [...recent].sort((a, b) => a.at - b.at);
  for (const e of ordered) {
    state = homeostasis(state, setpoints, { rate: 0.15 });
    const intensity = Math.max(0.2, Math.min(1, e.weight || 0.5));
    state = applyLimbicDelta(state, appraiseAmygdala({ kind: 'progress', intensity }));
    if (e.prompt) state = appraiseTask(e.prompt, state);
  }
  return {
    state,
    setpoints,
    attentionGain: thalamusGate(state),
    exploreBias: basalGangliaExploreBias(state),
  };
}

/**
 * The project Evermind's resting temperament: the MEAN personality of the agents
 * assigned to the project (`ide_agents.psychometric`, migration 0289). A project has
 * no personality column of its own, so its baseline is composed from the agents that
 * work it — no new schema, no unset/dead column.
 *
 * ONE batched query (no N+1): all of the project's psychometric-bearing agents load in
 * a single `WHERE tenant_id = … AND project_id = … AND psychometric IS NOT NULL` read,
 * projecting only the `psychometric` column. It runs INSIDE the read-through-cached
 * contributions read (keyed by the per-project version token, 10s TTL), so this stable
 * data is aggregated at most once per cache window, never per request. Returns
 * `undefined` when no assigned agent carries a personality, so the neutral fallback
 * holds.
 */
async function loadProjectRestingProfile(
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<PsychProfile | undefined> {
  const rows = await db
    .select({ psychometric: ideAgents.psychometric })
    .from(ideAgents)
    .where(
      and(
        eq(ideAgents.tenantId, tenantId),
        eq(ideAgents.projectId, projectId),
        isNotNull(ideAgents.psychometric),
      ),
    );
  const profiles = rows.map((r) => {
    try {
      return JSON.parse(r.psychometric as string) as PsychProfile;
    } catch {
      return undefined;
    }
  });
  return aggregateProjectPsychometric(profiles);
}

/** The Evermind console's read payload: the head summary + live learning activity. */
export interface ProjectEvermindContributions {
  version: number;
  seeded: boolean;
  mode: ProjectEvermindMode;
  contributions: number;
  inferenceEnabled: boolean;
  teacherModel: string | null;
  lastLearnedAt: string | null;
  pending: number;
  recent: ProjectEvermindRecentEntry[];
  /** Per-version training telemetry (newest first) — loss + weight movement, the
   *  real data behind each neocortex update, surfaced on the Knowledge Map. */
  training: ProjectEvermindTrainingPoint[];
  /** The latest automatic regression check (▲/▼ vs the previous version), or null. */
  eval: ProjectEvermindEvalPoint | null;
  /** Current affective (limbic) state — powers the brain-map's limbic regions. */
  affect: ProjectEvermindAffect;
  /** ISO timestamp this head auto-quarantined after a streak of incoherent serves
   *  (null when healthy) — the console renders a badge + reason off it. */
  quarantinedAt: string | null;
  /** The probe-failure reason behind `quarantinedAt` (null when healthy). */
  quarantineReason: string | null;
  /** The coding-quality gate's verdict for this head — "coding eval X% of baseline,
   *  needs 90%" in the console. See {@link evermindQualifiesForCoding}. */
  codingGate: EvermindCodingGate;
}

/**
 * The combined read for the Evermind inspection console: the head summary plus the
 * coordinator's live activity (pending depth + recent-contributions ring). Served
 * through the read-through cache keyed by the per-project version token, so a busy
 * poll doesn't hammer the DB or the coordinator DO, yet a seed/merge/toggle (all of
 * which bump the token) invalidates it immediately.
 */
export async function getProjectEvermindContributions(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<ProjectEvermindContributions> {
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:contrib:${tenantId}:${projectId}:v:${token}`,
    async (): Promise<ProjectEvermindContributions> => {
      const head = await getProjectEvermindHead(env, db, tenantId, projectId);
      const activity = await getProjectEvermindActivity(env, tenantId, projectId);
      const restProfile = await loadProjectRestingProfile(db, tenantId, projectId);
      return {
        version: head.version,
        seeded: head.version > 0,
        mode: head.mode,
        contributions: head.contributions,
        inferenceEnabled: head.inferenceEnabled,
        teacherModel: head.teacherModel,
        lastLearnedAt: head.lastLearnedAt,
        pending: activity.pending,
        recent: activity.recent,
        training: activity.training,
        eval: activity.eval,
        affect: computeProjectAffect(activity.recent, restProfile),
        quarantinedAt: head.quarantinedAt,
        quarantineReason: head.quarantineReason,
        codingGate: evermindQualifiesForCoding(head),
      };
    },
    { kvTtlSeconds: 10 },
  );
}

/** A scored recall match — a recent contribution plus its 0..1 relevance to a task. */
export type ProjectEvermindValidateMatch = RankedEvermindRecall;

/** How a Validate ranking was produced: the model's own SSM embedding (semantic recall,
 *  matching what inference actually retrieves) or a lexical TF-cosine fallback used when
 *  the model/coordinator can't be reached. */
export type ProjectEvermindRecallMethod = 'embedding' | 'lexical';

/**
 * The Validate result: for a candidate task prompt, which of the project Evermind's
 * learned memories would answer it (ranked, best first), plus the id of the top
 * match. Read-only preview — never teaches or merges.
 */
export interface ProjectEvermindValidateResult {
  prompt: string;
  version: number;
  seeded: boolean;
  matches: ProjectEvermindValidateMatch[];
  /** Id of the best match (the memory most likely used to respond), or null if none. */
  primaryId: number | null;
  /** Which ranker produced these matches (surfaced so the UI can be honest about it). */
  method: ProjectEvermindRecallMethod;
}

/**
 * Ask the coordinator for SSM-embedding recall over the learned ring: it embeds the
 * query with the current model and cosine-ranks each memory's stored embedding.
 * Returns `{ matches:{id,score}[], method }`, or null when the binding is unset / the
 * call fails, so the caller falls back to lexical recall.
 */
async function dispatchProjectEvermindRecall(
  env: Env,
  tenantId: number,
  projectId: number,
  query: string,
): Promise<{ matches: Array<{ id: number; score: number }>; method: string } | null> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return null;
  try {
    const res = await stub.fetch('https://coordinator/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { matches?: unknown; method?: unknown } | null;
    if (!body || !Array.isArray(body.matches)) return null;
    const matches = body.matches.filter(
      (m): m is { id: number; score: number } =>
        !!m && typeof (m as { id?: unknown }).id === 'number' && typeof (m as { score?: unknown }).score === 'number',
    );
    return { matches, method: typeof body.method === 'string' ? body.method : 'embedding' };
  } catch {
    return null;
  }
}

/**
 * Validate: given a candidate task prompt, rank the project Evermind's recent learned
 * memories by how well each would answer it — the "which memory would be used to
 * respond?" preview behind the console's Validate button (and the reply-time grounding
 * in {@link recallProjectEvermindMemory}). Prefers the model's own SSM-EMBEDDING recall
 * (so the preview matches what inference actually retrieves) and falls back to the
 * lexical TF-cosine ranker when the coordinator/model can't be reached. Cached behind
 * the head version token + a prompt hash so a re-validate is free until the model
 * learns something new.
 */
export async function validateProjectEvermindRecall(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  prompt: string,
  opts: { limit?: number } = {},
): Promise<ProjectEvermindValidateResult> {
  const clean = prompt.trim().slice(0, 2000);
  // The console's Validate wants the top few; reply-time recall wants a POOL wide
  // enough that chat-tiering has something to promote from (a chat's own memory that
  // ranks 11th project-wide must still be reachable). The size is part of the cache
  // key — two callers asking for different depths are different questions.
  const limit = Math.max(1, Math.trunc(opts.limit ?? DEFAULT_VALIDATE_MATCHES));
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:validate:${tenantId}:${projectId}:v:${token}:n${limit}:${hashRecallQuery(clean)}`,
    async (): Promise<ProjectEvermindValidateResult> => {
      const contrib = await getProjectEvermindContributions(env, db, tenantId, projectId);
      const base = { prompt: clean, version: contrib.version, seeded: contrib.seeded };

      // Prefer the model's own embedding recall (semantic, matches inference-time
      // retrieval). `method === 'embedding'` means it ran — even an empty match list is
      // an authoritative "nothing learned matches". Anything else → lexical fallback.
      const emb = await dispatchProjectEvermindRecall(env, tenantId, projectId, clean);
      if (emb && emb.method === 'embedding') {
        const byId = new Map(contrib.recent.map((e) => [e.id, e]));
        const matches: ProjectEvermindValidateMatch[] = emb.matches
          .map(({ id, score }): ProjectEvermindValidateMatch | null => {
            const e = byId.get(id);
            return e ? { ...e, score } : null;
          })
          .filter((m): m is ProjectEvermindValidateMatch => m != null)
          .slice(0, limit);
        return { ...base, matches, primaryId: matches[0]?.id ?? null, method: 'embedding' };
      }

      const matches = rankEvermindRecall(clean, contrib.recent, { limit });
      return { ...base, matches, primaryId: matches[0]?.id ?? null, method: 'lexical' };
    },
    { kvTtlSeconds: 30 },
  );
}

/** One recalled memory for a Brain reply — a learned exemplar + its relevance. */
export interface ProjectEvermindRecallItem {
  id: number;
  text: string;
  score: number;
  /** Which tier this memory came from: `chat` = contributed by THIS conversation,
   *  `project` = the wider project (including memories with no chat recorded). */
  tier: 'chat' | 'project';
}

/** The reply-time recall payload the Brain run loop consumes (mirrors brain-embedded
 *  `EvermindRecallResult`): the project's learning posture + the recalled memories. */
export interface ProjectEvermindRecallResult {
  seeded: boolean;
  version: number;
  mode: ProjectEvermindMode;
  items: ProjectEvermindRecallItem[];
  /** How the returned memories split across the two tiers. Surfaced so a recall is
   *  explainable — "6 from this chat, 2 from the project" — instead of the user having
   *  to guess why the assistant knows something. Both 0 when nothing was recalled. */
  tiers: { fromChat: number; fromProject: number };
}

/** Snippet length for a recalled memory shown in the chat (keeps the prompt block small). */
const RECALL_SNIPPET_CHARS = 240;

/** Matches the console's Validate preview returns when a caller does not say. */
const DEFAULT_VALIDATE_MATCHES = 8;

/** Memories a reply-time recall injects into the prompt. Unchanged by tiering — the
 *  tiers decide WHICH memories fill this budget, never how many. */
const RECALL_LIMIT = 8;

/**
 * Candidates ranked before chat-tiering picks {@link RECALL_LIMIT} of them.
 *
 * It has to exceed the return budget or tiering cannot do its job: a memory from THIS
 * chat that ranks below the top 8 project-wide would never enter the pool to be
 * promoted, and the chat would keep being answered with other conversations' memories
 * — the exact bug. Wide enough to reach a chat's own history, bounded so the cached
 * ranking stays small.
 */
const RECALL_CANDIDATE_POOL = 32;

/**
 * Recall the project Evermind's learned memories most relevant to `query`, for a
 * project-scoped Brain reply. Wraps {@link validateProjectEvermindRecall} (the same
 * cached lexical ranker the console's Validate uses) and adds the head's learning
 * posture (mode/version) so the run loop knows whether the turn will also be
 * contributed back. Returns an unseeded result (no items) when the project has no
 * base model, so the caller can always render.
 */
export async function recallProjectEvermindMemory(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  query: string,
  opts: { chatId?: number | null } = {},
): Promise<ProjectEvermindRecallResult> {
  const empty = { fromChat: 0, fromProject: 0 };
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (head.version < 1) return { seeded: false, version: 0, mode: head.mode, items: [], tiers: empty };
  const clean = query.trim();
  if (!clean) return { seeded: true, version: head.version, mode: head.mode, items: [], tiers: empty };

  // Rank a WIDE pool project-wide, then let the chat's own memories take precedence
  // within the reply budget. Ranking stays project-wide on purpose: the tier decides
  // precedence, not eligibility, so a new chat is still answered from what the project
  // knows instead of from nothing. See `evermindChatTiering` for the argument in full.
  const validate = await validateProjectEvermindRecall(
    env, db, tenantId, projectId, clean, { limit: RECALL_CANDIDATE_POOL },
  );
  const usable = validate.matches
    .map((m) => ({
      id: m.id,
      text: ((m.text ?? m.prompt ?? '') as string).replace(/\s+/g, ' ').trim().slice(0, RECALL_SNIPPET_CHARS),
      score: m.score,
      chatId: m.chatId,
    }))
    .filter((it) => it.text.length > 0);

  const chatId = opts.chatId ?? null;
  const tiered = tierRecallByChat(usable, chatId, RECALL_LIMIT);
  const items: ProjectEvermindRecallItem[] = tiered.items.map(({ chatId: source, ...rest }) => ({
    ...rest,
    tier: chatId != null && source === chatId ? 'chat' : 'project',
  }));
  return {
    seeded: true,
    version: head.version,
    mode: head.mode,
    items,
    tiers: { fromChat: tiered.fromChat, fromProject: tiered.fromProject },
  };
}

/**
 * Recall the project's Evermind lessons relevant to `query` and render them as a cloud-
 * run prompt block, so an agent is grounded in prior experience — past run outcomes AND
 * the causes of past incidents (contributed by incident post-mortems) — and does not
 * repeat mistakes that caused incidents. Best-effort '' when unseeded / empty / failed.
 */
export async function buildEvermindLessonsBlock(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  query: string,
  topK = 4,
): Promise<string> {
  try {
    // Resolve FIRST: a raw projectId can point at the CONTAINER's default head rather
    // than this project's real build, so a cloud ticket would be grounded on a different
    // Evermind than the chat that dispatched it. Every other reader here resolves
    // (projectEvermindRoutes, projectMemory, brainEvermindLearning) — this was the one
    // that did not. Unresolvable falls through to the raw id; the catch returns ''.
    const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
    const res = await recallProjectEvermindMemory(env, db, tenantId, effectiveId, query);
    if (!res.seeded || res.items.length === 0) return '';
    const lines = res.items.slice(0, topK).map((i) => `- ${i.text.slice(0, 320)}`);
    if (lines.length === 0) return '';
    return `## Prior lessons for this work (from past runs & incident post-mortems)\n\n`
      + `The project's Evermind memory recalled these lessons relevant to this task. Apply them, and do NOT repeat the mistakes or incident causes described:\n\n`
      + lines.join('\n');
  } catch {
    return '';
  }
}

export async function flushProjectEvermind(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/flush');
}

/**
 * The ONE way this module talks to a project's coordinator: resolve the stub, POST,
 * parse. Every maintenance door (flush / reindex / discard-pending / forget) rides it,
 * so "what happens when the binding is unset" is answered in exactly one place.
 */
async function dispatchCoordinator(
  env: Env,
  tenantId: number,
  projectId: number,
  path: string,
  body?: Record<string, unknown>,
): Promise<LearnDispatchResult> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return { ok: false, status: 503, body: { error: 'concurrent learning not configured (no coordinator binding)' } };
  const res = await stub.fetch(`https://coordinator${path}`, {
    method: 'POST',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body: parsed };
}

/**
 * Recompute every learned memory's recall embedding against the CURRENT head. Memories
 * are embedded at merge time with the model as it was then, while recall embeds the
 * QUERY with today's model — so recall quality decays silently as the head learns.
 * This is the "reindex" the console exposes.
 */
export async function reindexProjectEvermindRecall(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/reindex');
}

/** Drop queued-but-unmerged contributions (a bad import/teach batch) without touching
 *  anything already learned. */
export async function discardProjectEvermindPending(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/discard-pending');
}

/** Remove specific learned memories from the recall ring so they can no longer be
 *  recalled or used to ground a reply. Used by the knowledge analyzer's repair pass. */
export async function forgetProjectEvermindMemories(
  env: Env,
  tenantId: number,
  projectId: number,
  ids: number[],
): Promise<LearnDispatchResult> {
  if (ids.length === 0) return { ok: true, status: 200, body: { forgotten: 0 } };
  return dispatchCoordinator(env, tenantId, projectId, '/forget', { ids });
}

/** One raw memory to fold into the model — the `key` is echoed back so the caller
 *  (the VS Code importer) knows exactly which snapshot entries were absorbed and can
 *  safely compact THOSE to stubs. `text` is the fact body; `prompt` its optional cue. */
export interface MemoryExtractEntry {
  key: string;
  text: string;
  prompt?: string;
  weight?: number;
}

/** Outcome of an extract-memories run: which keys were absorbed (queued for learning),
 *  which were skipped and why, and the merged version after a single closing flush — so
 *  the caller only compacts entries the model has actually taken in. */
export interface MemoryExtractResult {
  /** Keys accepted into the learn queue — the safe-to-compact set. */
  absorbed: string[];
  /** Number of accepted memories written to project facts on explicit import. */
  factsWritten?: number;
  /** Keys the coordinator rejected (too short / dispatch failure), with a reason. */
  skipped: Array<{ key: string; reason: string }>;
  /** Contributions merged by the closing flush. */
  merged: number;
  /** The model version after the flush (the version stamped into each stub). */
  version: number;
}

/** Hard cap on entries folded per request — bounds the batch (and the serialized
 *  coordinator calls behind it) so one import can't wedge the DO. */
export const MEMORY_EXTRACT_MAX_ENTRIES = 500;

/**
 * Fold a batch of raw memories into ONE project Evermind, then flush once so the
 * knowledge is actually merged (not just queued) before the caller compacts the
 * source. This is the server half of the VS Code Evermind console's "Import from
 * builderforce-memory" action: the editor reads the local memory snapshot and POSTs
 * the entries here; each is enqueued via {@link dispatchProjectEvermindLearnText}
 * (the same producer door "Teach" uses), and a single closing {@link flushProjectEvermind}
 * merges them. Only a SEEDED + CONNECTED Evermind can learn — an unseeded/frozen target
 * is rejected up-front so the UI explains rather than silently absorbing nothing.
 */
export async function extractMemoriesToEvermind(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  entries: MemoryExtractEntry[],
  opts?: { persistProjectFacts?: boolean },
): Promise<{ ok: true; result: MemoryExtractResult } | { ok: false; status: number; error: string }> {
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (head.version < 1) return { ok: false, status: 400, error: 'this project’s Evermind is not set up yet — enable it before importing memories' };
  if (head.mode !== 'connected') return { ok: false, status: 400, error: 'learning is frozen for this Evermind — set it to Connected before importing' };

  const capped = entries.slice(0, MEMORY_EXTRACT_MAX_ENTRIES);
  const absorbed: string[] = [];
  const accepted: Array<{ key: string; text: string }> = [];
  const skipped: Array<{ key: string; reason: string }> = [];

  // Serialized on purpose: the coordinator is a single DO that adapts each exemplar in
  // its alarm, so firing these concurrently just contends on the same lock. One
  // client→gateway round-trip carries the whole batch (the N+1 we avoid is on the WIRE).
  for (const e of capped) {
    const text = (e.text ?? '').trim();
    if (text.length < 20) { skipped.push({ key: e.key, reason: 'too short (min 20 chars)' }); continue; }
    const res = await dispatchProjectEvermindLearnText(env, tenantId, projectId, text, e.weight, e.prompt);
    if (res.ok) {
      absorbed.push(e.key);
      if (opts?.persistProjectFacts) accepted.push({ key: e.key, text: stripReasoningScratchpad(text) });
      continue;
    }
    const err = res.body['error'];
    skipped.push({ key: e.key, reason: typeof err === 'string' ? err : `dispatch failed (${res.status})` });
  }

  // Merge the queued contributions now so the caller compacts only truly-absorbed facts.
  let merged = 0;
  let version = head.version;
  if (absorbed.length > 0) {
    const flush = await flushProjectEvermind(env, tenantId, projectId);
    if (flush.ok) {
      const m = flush.body['merged'];
      const v = flush.body['version'];
      merged = typeof m === 'number' ? m : 0;
      version = typeof v === 'number' ? v : head.version;
    }
  }

  const factsWritten = opts?.persistProjectFacts
    ? await importProjectMemoryFacts(env, db, tenantId, projectId, accepted)
    : undefined;
  return { ok: true, result: { absorbed, skipped, merged, version, ...(factsWritten !== undefined ? { factsWritten } : {}) } };
}

/** Set the learning mode (connected | offline-frozen). Bumps the head cache. */
export async function setProjectEvermindMode(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  mode: ProjectEvermindMode,
): Promise<void> {
  await db
    .update(projectEvermind)
    .set({ mode, updatedAt: new Date() })
    .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)));
  await invalidateProjectEvermindHead(env, tenantId, projectId);
}
