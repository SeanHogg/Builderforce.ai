/**
 * Build entry (`buildPlugin.mjs` → `plugins/sessionAgents.mjs`, a Node bundle): the host of a session's assigned agents
 * (`@builderforce/agent-workforce/session-run`, the one the board uses) and the folding of due work into a run's report, for
 * the container's unbundled host code. `sessionAgents.mjs` loads it once the workforce has reported.
 */
export { runHeadlessSessionAgents } from '@builderforce/agent-workforce/session-run';
export { foldDueWork } from '@builderforce/agent-workforce/run-report';
