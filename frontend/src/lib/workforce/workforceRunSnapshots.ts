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
import { agentStateFromEvents, isStateEvent, type AgentRunState } from '@/lib/canvas/agentRunState';

/** An agent's state, with the facts a snapshot needs to say it (the tool in flight, the tool awaiting approval, why it failed). */
export interface AgentRunReading {
  state: AgentRunState;
  /** `executing`: the tool being run. `waiting`: the tool a person is asked to approve. */
  tool?: string;
  /** `failed`: why. */
  error?: string;
}

const IDLE: AgentRunReading = { state: 'idle' };

type RunEventOf = Extract<WorkforceEvent, { type: 'run.event' }>;

/** Each agent's CURRENT-run tail: its `run.event`s since its last `run.settled`. An agent with none has no entry. */
export type AgentRunTails = ReadonlyMap<string, readonly RunEventOf[]>;

/**
 * The most run events kept per agent. A run that never settles must not grow its tail without bound; the state a tail
 * reads is the fold of its latest events, so the newest `RUN_TAIL_LIMIT` carry it. The tail is trimmed back to this once it
 * reaches twice the limit, so a trim is amortised over `RUN_TAIL_LIMIT` events rather than paid on every one.
 */
export const RUN_TAIL_LIMIT = 256;

/** Fold ONE event into the tails: a settle clears its agent's tail, a run event extends it (bounded by {@link RUN_TAIL_LIMIT}). The unit the publisher's index runs per event. */
export function foldRunTail(tails: Map<string, RunEventOf[]>, event: WorkforceEvent): void {
  if (event.type === 'run.settled') tails.delete(event.agentId);
  else if (event.type === 'run.event') {
    const tail = tails.get(event.agentId);
    if (!tail) {
      tails.set(event.agentId, [event]);
      return;
    }
    tail.push(event);
    if (tail.length >= RUN_TAIL_LIMIT * 2) trimTail(tail);
  }
}

/**
 * Trim a tail to its newest {@link RUN_TAIL_LIMIT} events, but keep what a reading needs from the dropped part: the latest
 * state-bearing event (else a long run of non-state events would hide `executing`/`recovering`) and the latest event that
 * names a tool (the label an `executing` reading shows). Each is kept only when the newest window holds none of its kind.
 */
function trimTail(tail: RunEventOf[]): void {
  const cut = tail.length - RUN_TAIL_LIMIT;
  const anchors: RunEventOf[] = [];
  for (const wanted of [isStateEvent, (event: RunEventOf) => Boolean(event.tool)]) {
    if (tail.slice(cut).some(wanted)) continue;
    const at = tail.slice(0, cut).findLastIndex(wanted);
    if (at >= 0 && !anchors.includes(tail[at]!)) anchors.push(tail[at]!);
  }
  anchors.sort((a, b) => a.seq - b.seq);
  tail.splice(0, cut, ...anchors);
}

/** The tails of a whole history, in one pass (the full scan the publisher's incremental index must equal). */
export function runTailsOf(history: readonly WorkforceEvent[]): Map<string, RunEventOf[]> {
  const tails = new Map<string, RunEventOf[]>();
  for (const event of history) foldRunTail(tails, event);
  return tails;
}

/**
 * Every agent's state. Precedence, highest first: a pending approval (waiting); a running assignment (what its run's events
 * say, thinking until the first); a failed latest assignment (failed); otherwise idle. A queued, finished or cancelled
 * assignment is idle: nothing of that agent is in flight.
 */
export function workforceAgentReadingsFromTails(status: Pick<WorkforceStatus, 'agents' | 'approvals' | 'assignments'>, tails: AgentRunTails): Record<string, AgentRunReading> {
  const readings: Record<string, AgentRunReading> = {};
  for (const agent of status.agents) {
    const approval = status.approvals.find((pending) => pending.agentId === agent.id);
    if (approval) {
      readings[agent.id] = { state: 'waiting', tool: approval.tool };
    } else if (agent.status === 'running') {
      const events = tails.get(agent.id) ?? [];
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
