import { useMemo } from 'react';
import { foldProtocol, type WorldState } from '@builderforce/agent-world';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { RUN_STEP_TOOLS } from '@builderforce/agent-workforce/session-run/contract';
import { objectBeingTouched } from '@/lib/sessionAgents/runSteps';
import { agentColourSlot, type AgentArea } from '@builderforce/agent-world/identity';
import { figureIdOf, memberAreas, memberNames } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import { useOpenRunDetails } from '@/lib/sessionAgents/sessionRuns';
import type { SessionAgent, SessionAgentRunDetail } from '@/lib/sessionAgentsApi';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import { serverSessionOf, useCanvasBoardBridge } from '../canvasBoardBridge';

/** The figure an agent already has in the World (the roster may know a manifest agent by either spelling), else the one it gets. */
export function worldFigureId(world: Pick<WorldState, 'agents'>, agentRef: string): string {
  return world.agents.some(({ id }) => id === agentRef) ? agentRef : figureIdOf(agentRef);
}

const NO_NAMES: ReadonlyMap<string, string> = new Map();

/**
 * The session's assigned agents in the World, each open run standing its agent at the object it is working on. `names` is what the
 * workspace calls them now; what an assignment or a run saved is for an agent it no longer lists. Pure.
 */
export function foldSessionAgents(world: WorldState, assigned: readonly SessionAgent[], runs: readonly SessionAgentRunDetail[], names = NO_NAMES): WorldState {
  let state = world;
  const join = (agentRef: string, savedName: string | null): string => {
    const name = names.get(agentRef) ?? savedName;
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

/** Each agent the workspace gave an area, known by it: its figure and lane wear the area's colour, as its avatar does. Pure. */
export function withAgentAreas(world: WorldState, areas: ReadonlyMap<string, AgentArea>): WorldState {
  const areaOf = ({ id, agentRef }: WorldState['agents'][number]) => areas.get(id) ?? (agentRef ? areas.get(agentRef) : undefined);
  const news = (agent: WorldState['agents'][number]) => { const area = areaOf(agent); return area !== undefined && area !== agent.area; };
  // The same world when nothing is new, so nothing that reads it draws again.
  if (!world.agents.some(news)) return world;
  return {
    ...world,
    agents: world.agents.map((agent) => {
      const area = areaOf(agent);
      return area ? { ...agent, area, colorIndex: agentColourSlot({ id: agent.id, area }) } : agent;
    }),
  };
}

/** Add the board session's agents to the World's roster. Unchanged for a draft session, or outside a board. */
export function useSessionAgentWorld(world: WorldState): WorldState {
  const sessionId = serverSessionOf(useCanvasBoardBridge());
  const { agents } = useSessionAgents(sessionId);
  const runs = useOpenRunDetails(sessionId);
  const { members } = useTeamRoster();
  const areas = useMemo(() => memberAreas(members), [members]);
  const names = useMemo(() => memberNames(members), [members]);
  return useMemo(() => withAgentAreas(foldSessionAgents(world, agents ?? [], runs, names), areas), [world, agents, runs, names, areas]);
}
