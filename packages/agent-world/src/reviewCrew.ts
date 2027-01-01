/**
 * A live review run's workers, as the world sees them (P7.1): ONE mapping, so each worker of the run stands in the World as one of
 * the review's crew. It walks in through the city gate, stands at the file it is reading, and leaves when its lane or the run ends.
 * The input shape is restated here (as `ChildAgent` is) so the world never imports a host's review types. The stage entry stays free of
 * `@builderforce/spend-contract` (hosts type-check it from source), so a path is its own task: no clipping.
 */
import type { WorldActivityState, WorldAgent } from "./activityModel.js";
import { agentColourSlot } from "./agentIdentity.js";

/** One worker of a live review run: one lane per worker per phase. */
export interface ReviewCrewLane {
  phase: string;
  id: number;
  /** The file it is reading; absent between files. */
  path?: string;
}

/** A live review run, as the world needs it. */
export interface ReviewCrewRun {
  runId: string;
  lanes: readonly ReviewCrewLane[];
}

/** The crew's role: one of the review crew roles (`REVIEW_CREW_ROLES`). */
const REVIEW_CREW_ROLE = "review";

/** Stable id: the same worker of the same run is the same figure on every render. */
export const reviewCrewId = (runId: string, lane: ReviewCrewLane): string => `review:${runId}:${lane.phase}:${lane.id}`;

/** Pure. A live run's workers become crew agents, standing at the file they are reading. `name` is the host's localized label. */
export function reviewCrewAgents(run: ReviewCrewRun | null, name: (lane: ReviewCrewLane) => string): WorldAgent[] {
  if (!run) return [];
  return run.lanes.map((lane) => {
    const id = reviewCrewId(run.runId, lane);
    return {
      id, role: REVIEW_CREW_ROLE, name: name(lane), crew: true, lead: false, executive: false, state: "executing",
      ...(lane.path ? { focus: lane.path, task: lane.path } : {}),
      colorIndex: agentColourSlot(id), runs: 0, tokens: 0, spentMc: 0, actions: 0,
    };
  });
}

/** Pure. Adds the crew to a world. No crew: the same object (no re-render). No world: a world holding only the crew. */
export function withReviewCrew<T extends WorldActivityState>(world: T | undefined, crew: readonly WorldAgent[]): T | WorldActivityState | undefined {
  if (crew.length === 0) return world;
  if (!world) return { agents: crew, asks: [] };
  const ids = new Set(crew.map((agent) => agent.id));
  return { ...world, agents: [...world.agents.filter((agent) => !ids.has(agent.id)), ...crew] };
}
