/**
 * An agent HELD by a Pause (`agent.status` with `paused`): its run waits at a step boundary until Resume. The fold keeps the
 * spans it was held for, so the timeline draws each one on the agent's lane. Pure: no DOM, no I/O.
 */

/** One span an agent was held: `to` is absent while it still is. */
export interface WorldPause {
  agentId: string;
  from: number;
  to?: number;
}

/** How many spans the world keeps, newest last. */
export const PAUSE_LIMIT = 40;

/** The spans after the agent's pause became `paused` at `ts`: a pause opens a span, a resume closes the open one; no change keeps them. */
export function foldPause(pauses: readonly WorldPause[] | undefined, agentId: string, paused: boolean, ts: number): WorldPause[] {
  const list = pauses ?? [];
  const open = list.findIndex((span) => span.agentId === agentId && span.to === undefined);
  if (paused === open >= 0) return list as WorldPause[];
  const next = paused ? [...list, { agentId, from: ts }] : list.map((span, index) => (index === open ? { ...span, to: Math.max(span.from, ts) } : span));
  return next.slice(-PAUSE_LIMIT);
}
