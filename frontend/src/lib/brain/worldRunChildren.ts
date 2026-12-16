import { useEffect, useState } from 'react';
import { mapChildAgents, type ChildAgent, type ProtocolBody } from '@builderforce/agent-world';
import { getRunSnapshot, subscribeRun, type RunChild } from '@seanhogg/builderforce-brain-embedded';
import { agentStateFromSnapshot } from '../canvas/agentRunState';

/** A delegated child's agent in the web's world (its owner is the chat run `chat:<key>`). */
export const childAgentId = (child: Pick<RunChild, 'key'>): string => `child:${child.key}`;

const isRunning = (child: RunChild): boolean => child.state === 'running';

/**
 * The world events for the children a run's snapshot lists, through the ONE child mapping both hosts use (agent-world's
 * `mapChildAgents`, the editor's child source too): every child joins under its owner (a review or verify slice as crew, at the gate),
 * each one still running shows its own run's state, and each one that is no longer running leaves, as the editor's whole-list update
 * says of a finished child.
 */
export function runChildBodies(ownerAgentId: string, children: readonly RunChild[]): ProtocolBody[] {
  const agents = children.map((child): ChildAgent => ({ agentId: childAgentId(child), parentId: ownerAgentId, name: child.role, role: child.role, label: child.label }));
  const joined = mapChildAgents(agents, new Set());
  const states: ProtocolBody[] = children.filter(isRunning).map((child) => ({ type: 'agent.status', agentId: childAgentId(child), state: agentStateFromSnapshot(getRunSnapshot(child.key)) }));
  const live = agents.filter((_, index) => isRunning(children[index]!));
  return [...joined.bodies, ...states, ...mapChildAgents(live, joined.ids).bodies];
}

/** A count that moves whenever a running child's own run cell changes, so the world re-reads that child's state. */
export function useRunChildTick(children: readonly RunChild[]): number {
  // One dependency for the effect: the running children's keys, as they are (a key may be a number or a string).
  const keys = JSON.stringify(children.filter(isRunning).map((child) => child.key));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const offs = (JSON.parse(keys) as RunChild['key'][]).map((key) => subscribeRun(key, () => setTick((count) => count + 1)));
    return () => { for (const off of offs) off(); };
  }, [keys]);
  return tick;
}
