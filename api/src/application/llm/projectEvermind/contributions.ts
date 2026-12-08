import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getOrSetCached, getCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import { evermindQualifiesForCoding, type EvermindCodingGate } from '../evermindCodingGate';
import { getProjectEvermindHead, versionKey, type ProjectEvermindMode } from './head';
import {
  getProjectEvermindActivity,
  type ProjectEvermindRecentEntry,
  type ProjectEvermindTrainingPoint,
  type ProjectEvermindEvalPoint,
} from './activity';
import { computeProjectAffect, loadProjectRestingProfile, type ProjectEvermindAffect } from './affect';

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
