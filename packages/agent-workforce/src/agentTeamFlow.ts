import { grantsReviewNote } from "./grants.js";

/**
 * The ONE wording of the agent-team flow a model is told (Agent World convergence D6) — create or add the team, (re)start
 * the app's run, launch the workforce, then a PERSON accepts the grants. Read by the web canvas's tool results
 * (`canvas_add_agent_team`, `canvas_create_build`, `runtime.workforce_*`) and its Canvas and Studio prompts, so they cannot
 * drift apart; the grant-review sentence is `grantsReviewNote`. Model-facing: English, not localized. The tool names and
 * the internal-step suffix are the host's, passed in (this package does not know the canvas contract).
 */

/** What a model must tell the person while the web canvas's grant review waits. */
export const CANVAS_GRANTS_REVIEW_NOTE = grantsReviewNote({ where: "the Agent World (or on an agent's desk in the 3D room)" });

/** The launch step, for a result that carries the build's `projectId`; `internalStepSuffix` is the canvas's own reply-style tail. */
export const launchTeamNext = (internalStepSuffix: string): string =>
  `Call runtime.workforce_launch with this result's projectId and start: true. ${CANVAS_GRANTS_REVIEW_NOTE} ${internalStepSuffix}`;

/** The flow, for a system prompt; `teamTool` is the tool that adds the team (`CANVAS_AGENT_TEAM_TOOL`). */
export const agentTeamFlow = (teamTool: string): string =>
  `Then run it: ${teamTool} restarts the app's running run itself so the run declares the team (with no run, the run starts when the App surface is open and the preview runs); `
  + "then call runtime.workforce_launch with start: true; then tell the person to accept the grants in the Agent World or on an agent's desk in the 3D room. "
  + "Never say the team is working before a person accepted the grants.";
