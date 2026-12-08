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
import { and, eq, isNotNull } from 'drizzle-orm';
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
import { ideAgents } from '../../../infrastructure/database/schema';
import { aggregateProjectPsychometric } from '../../persona/psychometricCatalog';
import type { Db } from '../../../infrastructure/database/connection';
import type { ProjectEvermindRecentEntry } from './activity';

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
export async function loadProjectRestingProfile(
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
