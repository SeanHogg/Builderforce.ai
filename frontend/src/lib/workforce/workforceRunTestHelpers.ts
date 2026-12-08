/**
 * Shared test helpers for the workforce run snapshots: the whole-history reading the publisher's incremental tail index
 * replaced, and the independent oracle (the OLD scan: the agent's last settle, then its run events after it) the tails are
 * held against.
 */
import type { WorkforceEvent } from '@builderforce/agent-workforce';
import { agentStateFromEvents } from '@/lib/canvas/agentRunState';
import { runTailsOf, workforceAgentReadingsFromTails, type AgentRunReading } from './workforceRunSnapshots';

/** Every agent's state from a whole history: the tails of that history, read (a test reading; production keeps the tails per event). */
export const workforceAgentReadings = (status: Parameters<typeof workforceAgentReadingsFromTails>[0], history: Parameters<typeof runTailsOf>[0]) =>
  workforceAgentReadingsFromTails(status, runTailsOf(history));

/** The OLD whole-history scan of one RUNNING agent: its events after its last settle, folded with the table, untrimmed. Independent of `foldRunTail`. */
export function scanRunningReading(history: readonly WorkforceEvent[], agentId: string): AgentRunReading {
  let from = 0;
  history.forEach((event, at) => {
    if (event.type === 'run.settled' && event.agentId === agentId) from = at + 1;
  });
  const events = history.slice(from).flatMap((event) => (event.type === 'run.event' && event.agentId === agentId ? [event] : []));
  const state = agentStateFromEvents(events);
  const last = [...events].reverse().find((event) => event.tool);
  if (state === 'idle' || state === 'failed') return { state: 'thinking' };
  return state === 'executing' && last?.tool ? { state, tool: last.tool } : { state };
}
