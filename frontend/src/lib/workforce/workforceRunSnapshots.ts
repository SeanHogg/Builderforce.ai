/**
 * WHAT EACH AGENT OF A LAUNCHED WORKFORCE IS DOING, as the run snapshots the 3D room's stations read.
 *
 * The room's stations (`room-stations/agentStation.tsx`) read `useRunSnapshot(agentRunKey(sessionId, agentId))` through
 * `agentStateFromSnapshot`. A workforce does not run through the Brain's run store, so nothing wrote those cells and every
 * station stayed idle. This module is the ONE mapping from a workforce's reading of an agent (its status row, its pending
 * approvals, the events of its current run) to that agent's state, and from a state to the snapshot that reads back as it.
 * The state vocabulary and the event table are `agentRunState.ts`'s (the Agent World's table), so the list, the isometric
 * world and the room can never show an agent two states.
 *
 * Pure: no React, no run store, no clock but the one passed in.
 */
import type { BrainRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import type { WorkforceEvent, WorkforceStatus } from '@builderforce/agent-workforce';
import { agentStateFromEvents, type AgentRunState } from '@/lib/canvas/agentRunState';

/** An agent's state, with the facts a snapshot needs to say it (the tool in flight, the tool awaiting approval, why it failed). */
export interface AgentRunReading {
  state: AgentRunState;
  /** `executing`: the tool being run. `waiting`: the tool a person is asked to approve. */
  tool?: string;
  /** `failed`: why. */
  error?: string;
}

const IDLE: AgentRunReading = { state: 'idle' };

/** The events of an agent's CURRENT run: everything since its last settled one. */
function currentRunEvents(history: readonly WorkforceEvent[], agentId: string) {
  const lastSettled = history.reduce((index, event, at) => (event.type === 'run.settled' && event.agentId === agentId ? at : index), -1);
  return history.slice(lastSettled + 1).flatMap((event) => (event.type === 'run.event' && event.agentId === agentId ? [event] : []));
}

/**
 * Every agent's state. Precedence, highest first: a pending approval (waiting); a running assignment (what its run's events
 * say, thinking until the first); a failed latest assignment (failed); otherwise idle. A queued, finished or cancelled
 * assignment is idle: nothing of that agent is in flight.
 */
export function workforceAgentReadings(status: Pick<WorkforceStatus, 'agents' | 'approvals' | 'assignments'>, history: readonly WorkforceEvent[]): Record<string, AgentRunReading> {
  const readings: Record<string, AgentRunReading> = {};
  for (const agent of status.agents) {
    const approval = status.approvals.find((pending) => pending.agentId === agent.id);
    if (approval) {
      readings[agent.id] = { state: 'waiting', tool: approval.tool };
    } else if (agent.status === 'running') {
      const events = currentRunEvents(history, agent.id);
      const state = agentStateFromEvents(events);
      // The table says `idle`/`failed` once a run has finished; until the workforce settles it the agent is still working.
      const last = [...events].reverse().find((event) => event.tool);
      readings[agent.id] = state === 'idle' || state === 'failed' ? { state: 'thinking' } : state === 'executing' && last?.tool ? { state, tool: last.tool } : { state };
    } else if (agent.status === 'failed') {
      const error = [...status.assignments].reverse().find((assignment) => assignment.agentId === agent.id && assignment.status === 'failed')?.error;
      readings[agent.id] = { state: 'failed', ...(error ? { error } : {}) };
    } else {
      readings[agent.id] = IDLE;
    }
  }
  return readings;
}

/** The step a snapshot narrates for each in-flight state. */
const ACTIVITY_PHASE = { thinking: 'thinking', executing: 'tool' } as const;

/** The snapshot that reads back (`agentStateFromSnapshot`) as `reading.state`. */
export function runSnapshotFor(reading: AgentRunReading, now: number): BrainRunSnapshot {
  const base: BrainRunSnapshot = {
    running: false,
    streamingText: '',
    error: '',
    errorAction: null,
    pendingConfirm: null,
    messagesEpoch: 0,
    appended: [],
    hasTrace: false,
    trace: [],
    activity: null,
    byoUnresolved: [],
    providerCap: [],
    turn: null,
  };
  switch (reading.state) {
    case 'thinking':
    case 'executing':
      return { ...base, running: true, activity: { phase: ACTIVITY_PHASE[reading.state], ...(reading.tool ? { label: reading.tool } : {}), startedAt: now, step: 1 } };
    case 'waiting':
      return { ...base, running: true, pendingConfirm: { name: reading.tool ?? 'approval', args: {} } };
    case 'recovering': {
      const trace = [{ ts: new Date(now).toISOString(), category: 'message' as const, label: 'run.recovered', args: { fromStep: 0 } }];
      return { ...base, running: true, hasTrace: true, trace };
    }
    case 'failed':
      return { ...base, error: reading.error ?? 'failed' };
    case 'idle':
      return base;
  }
}
