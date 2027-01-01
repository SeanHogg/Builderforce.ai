import { describe, expect, it } from 'vitest';
import { foldProtocol, initialWorld } from '@builderforce/agent-world';
import { RUN_STEP_TOOLS } from '@builderforce/agent-workforce/session-run/contract';
import { agentRun, assignment, OBJECT_ID, runStep } from '@/lib/sessionAgents/sessionAgentTestkit';
import { agentColourSlot } from '@builderforce/agent-world/identity';
import { foldSessionAgents, withAgentAreas } from './useSessionAgentWorld';

describe('the session\'s agents in the World', () => {
  it('each assigned agent has one figure, the app\'s own included', () => {
    const roster = foldProtocol(initialWorld(), { type: 'agent.joined', agentId: 'content', role: 'Writer', source: 'workforce' }, { seq: 0, ts: 0 });
    const world = foldSessionAgents(roster, [assignment(), assignment({ agentRef: 'seat:finance', name: 'CFO' })], []);
    expect(world.agents.map(({ id }) => id)).toEqual(['content', 'seat:finance']);
  });

  it('regression: a working agent stands at the object it touched last', () => {
    const run = agentRun({ steps: [runStep({ type: 'note', tool: RUN_STEP_TOOLS.said, title: 'Filling in the plan' }), runStep({ id: 2, objectIds: [OBJECT_ID] })] });
    const [agent] = foldSessionAgents(initialWorld(), [assignment()], [run]).agents;
    expect(agent).toMatchObject({ id: 'content', state: 'executing', focus: `object:${OBJECT_ID}` });
  });

  it('an agent whose browser went away is not shown working', () => {
    const [agent] = foldSessionAgents(initialWorld(), [assignment()], [agentRun({ status: 'unresponsive' })]).agents;
    expect(agent?.state).not.toBe('executing');
  });

  it('regression: a renamed agent is called what the workspace calls it now, and one it no longer lists what was saved', () => {
    const world = foldSessionAgents(initialWorld(), [assignment({ agentRef: 'w-1', name: 'Ada' }), assignment({ agentRef: 'w-2', name: 'Bo' })], [], new Map([['w-1', 'Grace']]));
    expect(world.agents.map(({ name }) => name)).toEqual(['Grace', 'Bo']);
  });

  it('regression: the figure of an agent the workspace made wears the colour of the area it was given', () => {
    const world = foldSessionAgents(initialWorld(), [assignment({ agentRef: 'w-1', name: 'Ada' }), assignment({ agentRef: 'w-2', name: 'Bo' })], []);
    const shown = withAgentAreas(world, new Map([['w-1', 'reach']]));
    expect(shown.agents[0]).toMatchObject({ id: 'w-1', area: 'reach', colorIndex: agentColourSlot({ id: 'w-1', area: 'reach' }) });
    expect(shown.agents[1]).toBe(world.agents[1]);
    // Nothing new: the same world, so nothing draws again.
    expect(withAgentAreas(shown, new Map([['w-1', 'reach']]))).toBe(shown);
  });
});
