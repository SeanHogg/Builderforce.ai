import { useMemo } from 'react';
import { foldProtocol, type WorldState } from '@builderforce/agent-world';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { RUN_STEP_TOOLS } from '@builderforce/agent-workforce/session-run/contract';
import { objectBeingTouched } from '@/lib/sessionAgents/runSteps';
import { figureIdOf } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import { useOpenRunDetails } from '@/lib/sessionAgents/sessionRuns';
import type { SessionAgent, SessionAgentRunDetail } from '@/lib/sessionAgentsApi';
import { useCanvasBoardBridge } from '../canvasBoardBridge';

/** The figure an agent already has in the World (the roster may know a manifest agent by either spelling), else the one it gets. */
export function worldFigureId(world: Pick<WorldState, 'agents'>, agentRef: string): string {
  return world.agents.some(({ id }) => id === agentRef) ? agentRef : figureIdOf(agentRef);
}

/** The session's assigned agents in the World, each open run standing its agent at the object it is working on. Pure. */
export function foldSessionAgents(world: WorldState, assigned: readonly SessionAgent[], runs: readonly SessionAgentRunDetail[]): WorldState {
  let state = world;
  const join = (agentRef: string, name: string | null): string => {
    const agentId = worldFigureId(state, agentRef);
    if (!state.agents.some(({ id }) => id === agentId)) {
      state = foldProtocol(state, { type: 'agent.joined', agentId, role: name ?? agentId, ...(name ? { name } : {}), source: 'workforce' }, { seq: 0, ts: 0 });
    }
    return agentId;
  };
  for (const agent of assigned) join(agent.agentRef, agent.name);
  for (const run of runs) {
    // One whose runtime went silent is not shown working.
    if (run.status !== 'running') continue;
    const agentId = join(run.agentRef, run.agentName);
    const last = run.steps.at(-1);
    const stamp = { seq: 0, ts: Date.parse(last?.at ?? run.startedAt ?? '') || 0 };
    const said = run.steps.findLast((step) => step.tool === RUN_STEP_TOOLS.said);
    // The status first: naming a state clears where the agent stands. What it is doing is said in its own words.
    state = foldProtocol(state, { type: 'agent.status', agentId, state: 'executing', ...(said ? { task: said.title } : {}) }, stamp);
    const objectId = objectBeingTouched(run.steps);
    const call = run.steps.findLast((step) => step.type === 'canvas' && step.tool);
    if (objectId && call) state = foldProtocol(state, { type: 'agent.tool', agentId, tool: call.tool!, phase: 'start', place: objectPlaceId(objectId) }, stamp);
  }
  return state;
}

/** Add the board session's agents to the World's roster. Unchanged for a draft session, or outside a board. */
export function useSessionAgentWorld(world: WorldState): WorldState {
  const board = useCanvasBoardBridge();
  const sessionId = board?.persistence === 'server' ? board.sessionId : null;
  const { agents } = useSessionAgents(sessionId);
  const runs = useOpenRunDetails(sessionId);
  return useMemo(() => foldSessionAgents(world, agents ?? [], runs), [world, agents, runs]);
}
