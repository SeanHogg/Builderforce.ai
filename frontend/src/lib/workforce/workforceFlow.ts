import { grantsReviewNote } from '@builderforce/agent-workforce';
import { CANVAS_AGENT_TEAM_TOOL } from '@builderforce/creation-canvas-contract';
import { INTERNAL_STEP_SUFFIX } from '@/lib/canvasReplyStyleRule';

/**
 * The ONE wording of the agent-team flow the model is told — create or add the team, (re)start the app's run, launch
 * the workforce, then a PERSON accepts the grants. Read by the tools' results (`canvas_add_agent_team`,
 * `canvas_create_build`, `runtime.workforce_*`) and by the Canvas and Studio prompts, so they cannot drift apart.
 * Model-facing: English, not localized.
 */

/** What a model must tell the person while the grant review waits — the ONE grant-review wording (`grantsReviewNote`). */
export const GRANTS_REVIEW_NOTE = grantsReviewNote({ where: "the Agent World (or on an agent's desk in the 3D room)" });

/** The launch step, for a result that carries the build's `projectId`. */
export const LAUNCH_TEAM_NEXT = `Call runtime.workforce_launch with this result's projectId and start: true. ${GRANTS_REVIEW_NOTE} ${INTERNAL_STEP_SUFFIX}`;

/** The flow, for a system prompt. */
export const AGENT_TEAM_FLOW =
  `Then run it: ${CANVAS_AGENT_TEAM_TOOL} restarts the app's running run itself so the run declares the team (with no run, the run starts when the App surface is open and the preview runs); `
  + 'then call runtime.workforce_launch with start: true; then tell the person to accept the grants in the Agent World or on an agent\'s desk in the 3D room. '
  + 'Never say the team is working before a person accepted the grants.';
