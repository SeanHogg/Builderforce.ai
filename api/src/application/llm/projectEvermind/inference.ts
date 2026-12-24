/**
 * Inference consumer — the model pin / inference resolver, the benchmark-gated enable
 * toggle, auto-quarantine bookkeeping, and the per-head teacher + learning-mode setters.
 */
import { and, eq, sql } from 'drizzle-orm';
import { PROJECT_EVERMIND_PREFIX } from '@builderforce/model-artifact';
import type { EvermindCoherenceAssessment } from '@seanhogg/builderforce-memory/evermind';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { projectEvermind } from '../../../infrastructure/database/schema';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { evermindQualifiesForCoding } from '../evermindCodingGate';
import { getProjectEvermindHead, invalidateProjectEvermindHead, type ProjectEvermindMode } from './head';
import { resolveEffectiveEvermindProjectId } from './grouping';

/** The ONE "patch this project's head row + drop its cached reads" write the setters share. */
async function patchHeadRow(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  patch: Partial<typeof projectEvermind.$inferInsert>,
): Promise<void> {
  await db
    .update(projectEvermind)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(projectEvermind.tenantId, tenantId), eq(projectEvermind.projectId, projectId)));
  await invalidateProjectEvermindHead(env, tenantId, projectId);
}

/**
 * Model-pin prefix that targets a project's CURRENT Evermind version. A caller
 * pins `project_evermind:<projectId>` and the gateway expands it to the concrete
 * `evermind/<ref>` of the head version at run time — so each run transparently
 * picks up the latest learned model (pull-on-boundary via immutable per-version
 * refs + the per-isolate model cache). The spelling is the ref grammar's
 * `PROJECT_EVERMIND_PREFIX` (`@builderforce/model-artifact`), used directly.
 */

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
  if (!model.startsWith(PROJECT_EVERMIND_PREFIX)) return { matched: false, model };
  const projectId = Number(model.slice(PROJECT_EVERMIND_PREFIX.length).trim());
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
type SetInferenceResult =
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
  // Promote to serve (or disable) AND wipe the quarantine slate (streak + flags) so a
  // re-enabled head starts clean.
  await patchHeadRow(env, db, tenantId, projectId, {
    inferenceEnabled: enabled, serveFailureStreak: 0, quarantinedAt: null, quarantineReason: null,
  });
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
  await patchHeadRow(env, db, tenantId, projectId, { teacherModel });
}

/** Set the learning mode (connected | offline-frozen). Bumps the head cache. */
export async function setProjectEvermindMode(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  mode: ProjectEvermindMode,
): Promise<void> {
  await patchHeadRow(env, db, tenantId, projectId, { mode });
}
