/**
 * The names of the two model tools of the agent-team flow (add a team, then launch it), in one place: each tool's
 * text names the other, and importing them from each other's module would be an import cycle.
 */
import { AGENT_TEAM_TOOL } from "@builderforce/creation-canvas-contract";

/** This surface's binding of the ONE agent-team tool (`AGENT_TEAM_TOOL`, `@builderforce/creation-canvas-contract`). */
export const ADD_AGENT_TEAM_TOOL = AGENT_TEAM_TOOL.bindings.workspace;
export const LAUNCH_APP_TOOL = "workspace_launch_app";
