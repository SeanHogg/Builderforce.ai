/**
 * Seeding + version writes — R2 version objects, the base model (seed / reseed / the
 * generated default), project-creation provisioning, and the merge bookkeeping row bump.
 */
import { and, eq, sql } from 'drizzle-orm';
import { EvermindLM, EvermindModelPackage, BPETokenizer } from '@seanhogg/builderforce-memory-engine';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { projectEvermind } from '../../../infrastructure/database/schema';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getProjectEvermindHead, invalidateProjectEvermindHead, projectEvermindRef, type ProjectEvermindHead } from './head';
import { modelArtifactServices } from '../../modelArtifacts/modelArtifactServices';
import { advanceLiveProjectEvermind } from '../../modelArtifacts/advanceLiveEvermind';

/**
 * Own Model (docs/specs/own-model.md §3): a version the head just advanced to becomes a
 * `model_artifacts` row and the project's LIVE tenant model moves to it. Best-effort — the
 * learning loop never fails on the registry — but a failure is REPORTED, never skipped.
 */
async function registerLiveVersion(env: Env, db: Db, tenantId: number, projectId: number, version: number, name?: string): Promise<void> {
  try {
    const services = modelArtifactServices(env, db);
    if (!services) return;
    const result = await advanceLiveProjectEvermind(services.liveEvermind, { tenantId, projectId, version, name: name ?? null });
    if (!result.ok) {
      reportCaughtError(new Error(`${result.code}: ${result.reason}`), { source: 'application/llm/projectEvermind/seeding.ts', operation: 'registerLiveVersion', context: { tenantId, projectId, version }, level: 'warning' });
    }
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/projectEvermind/seeding.ts', operation: 'registerLiveVersion', context: { tenantId, projectId, version } });
  }
}

/** Minimal R2 slice we use for writing model versions (keeps this mockable). */
export interface ArtifactWriteStore {
  put(key: string, value: ArrayBuffer | string): Promise<unknown>;
}

/** A base model to seed a project head from: the weights and their BPE tokenizer. */
interface SeedEvermindParams {
  tenantId: number;
  projectId: number;
  name?: string;
  modelBlob: ArrayBuffer;
  tokenizer: { vocab: Record<string, number>; merges: string[] };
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
  params: SeedEvermindParams,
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
  await registerLiveVersion(env, db, tenantId, projectId, 1, name);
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
  params: SeedEvermindParams,
): Promise<ProjectEvermindHead> {
  const { tenantId, projectId } = params;
  const existing = await getProjectEvermindHead(env, db, tenantId, projectId);
  // Never seeded → this is an ordinary seed; reuse the one seeding implementation.
  if (existing.version < 1) {
    return seedProjectEvermind(env, db, store, params);
  }

  const nextVersion = existing.version + 1;
  await putProjectEvermindVersion(store, tenantId, projectId, nextVersion, params.modelBlob, params.tokenizer);

  const advanced = await db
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
    ))
    .returning({ id: projectEvermind.id });

  await invalidateProjectEvermindHead(env, tenantId, projectId);
  if (advanced.length > 0) await registerLiveVersion(env, db, tenantId, projectId, nextVersion, params.name?.trim() || existing.name);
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
  const advanced = await db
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
    ))
    .returning({ id: projectEvermind.id, name: projectEvermind.name });
  await invalidateProjectEvermindHead(env, tenantId, projectId);
  // A stale merge advanced nothing, so it registers nothing.
  if (advanced.length > 0) await registerLiveVersion(env, db, tenantId, projectId, newVersion, advanced[0]!.name);
}
