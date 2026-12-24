import { fileToolKind, fileToolPath } from '@builderforce/agent-tools';
import { agentStateFromSnapshot } from '../canvas/agentRunState';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createAskPort, foldProtocol, initialWorld, type AskDecision, type WorldState } from '@builderforce/agent-world';
import { canHoldRun, getRunSnapshot, resolveRunConfirm, setRunPaused, useRunSnapshot, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { runChildBodies, useRunChildTick } from './worldRunChildren';
import { runKeyOfWorldAgent, runPauseStatuses, usePauseSpans } from './worldRunPause';

const empty = initialWorld();
const requests = new WeakMap<object, { id: number; ts: number }>();
let next = 0;

function ticketOf(pending: object) {
  let ticket = requests.get(pending);
  if (!ticket) {
    ticket = { id: ++next, ts: Date.now() };
    requests.set(pending, ticket);
  }
  return ticket;
}

/** Where on the World a tool call works (`worldToolPlace` over the board's places); undefined ⇒ its file, if any. */
export type WorldToolPlaceOf = (tool: string, args: unknown) => string | undefined;

/**
 * The board's live chat and workforce use the same World state and their original pending requests. `placeOf`: the board's
 * places, so a build tool's call stands the agent at that build's kiosk and a shell command at the Terminal (M:1325-1329).
 */
export function useWorldRun(runKey: RunKey | null, workforce: WorldState = empty, onWorkforceAnswer?: (decision: AskDecision) => Promise<void>, placeOf?: WorldToolPlaceOf) {
  const snapshot = useRunSnapshot(runKey);
  const pending = snapshot.pendingConfirm;
  const agentId = `chat:${runKey}`;
  const ticket = pending && ticketOf(pending);
  const askId = ticket && `${agentId}:confirm:${ticket.id}`;
  // A running child's own run moving (its state) re-folds the world.
  const childTick = useRunChildTick(snapshot.children ?? []);
  // A run (or a child) held by a Pause stands still and reads "Paused"; its lane keeps each span it was held for, this run's only.
  const held = useMemo(() => runPauseStatuses(agentId, snapshot, snapshot.children ?? []), [agentId, snapshot, childTick]);
  const pauses = usePauseSpans(`${runKey}:${snapshot.turn?.startedAt ?? ''}`, held);
  // The chat agent STAYS in the World once its run settles: idle where it last worked (a figure that left at every run's end
  // and joined again with the next one vanished and reappeared). It is there while a run goes on, whenever its run cell holds
  // a trace (the chat has run, so a World opened afterwards shows it), and once a run of this key went on while the World was
  // open (a cell whose trace was since cleared keeps its agent until the World closes).
  const inRun = snapshot.running || !!pending;
  const [ranKey, setRanKey] = useState<RunKey | null | undefined>(undefined);
  useEffect(() => { if (inRun) setRanKey(runKey); }, [inRun, runKey]);
  const present = inRun || snapshot.trace.length > 0 || (ranKey !== undefined && ranKey === runKey);
  const worldState = useMemo(() => {
    if (runKey === null || !present) return workforce;
    const stamp = { seq: 0, ts: ticket?.ts ?? 0 };
    let state = foldProtocol(workforce, { type: 'agent.joined', source: 'chat', role: 'chat', agentId }, stamp);
    state = foldProtocol(state, { type: 'agent.status', agentId, state: agentStateFromSnapshot(snapshot) }, stamp);
    // The run's delegated children join under it (a review's crew at the gate); a finished one has left, and once the run
    // has settled they all have.
    if (inRun) for (const body of runChildBodies(agentId, snapshot.children ?? [])) state = foldProtocol(state, body, stamp);
    for (const status of held) state = foldProtocol(state, status.body, { seq: 0, ts: status.ts });
    if (pauses.length) state = { ...state, pauses: [...pauses] };
    for (const step of snapshot.trace) {
      if (step.category !== 'tool' || step.isError) continue;
      const kind = fileToolKind(step.label);
      const path = kind && fileToolPath(step.args);
      const place = placeOf?.(step.label, step.args);
      // On a board World (`placeOf`) every call counts, as the mockup's does: one naming no place clears the agent's place (its focus is cleared).
      if (!path && !place && !placeOf) continue;
      const finished = { seq: 0, ts: Date.parse(step.ts) };
      state = foldProtocol(state, { type: 'agent.tool', agentId, tool: step.label, phase: 'end', ...(path ? { path } : {}), ...(place ? { place } : {}) }, finished);
      if (path && kind !== 'read') state = foldProtocol(state, { type: 'file.changed', agentId, tool: step.label, path, change: kind === 'delete' ? 'delete' : 'edit' }, finished);
    }
    // The live step carries only the board object its arguments name (`activity.objectId`, as soon as it has streamed in):
    // its place is that build's kiosk, else the one its tool alone names (a shell call, a board's only build).
    const tool = snapshot.activity?.label;
    const liveObject = snapshot.activity?.objectId;
    const livePlace = tool ? placeOf?.(tool, liveObject ? { objectId: liveObject } : undefined) : undefined;
    if (tool) state = foldProtocol(state, { type: 'agent.tool', agentId, tool, phase: 'start', ...(livePlace ? { place: livePlace } : {}) }, stamp);
    if (!pending || !askId) return state;
    // An approval waits where the paused call would work (M:1356): a shell command's at the Terminal.
    const askPlace = placeOf?.(pending.name, pending.args);
    return foldProtocol(state, { type: 'agent.waiting', kind: 'approval', agentId, askId, question: pending.name, tool: pending.name, options: [], ...(askPlace ? { place: askPlace } : {}) }, stamp);
  }, [workforce, runKey, present, inRun, snapshot, ticket, agentId, pending, askId, childTick, held, pauses, placeOf]);
  const context = { worldState, runKey, askId, pending, workforce, onWorkforceAnswer };
  const live = useRef(context);
  useLayoutEffect(() => { live.current = context; });
  // The same port owns the in-flight decision while streaming snapshots re-render this host.
  const port = useRef<ReturnType<typeof createAskPort> | null>(null);
  const onAnswer = useCallback((answer: AskDecision) => {
    port.current ??= createAskPort({
      async release(decision) {
        const current = live.current;
        if (decision.askId === current.askId && current.runKey !== null) {
          if (getRunSnapshot(current.runKey).pendingConfirm === current.pending) resolveRunConfirm(current.runKey, decision.approved);
        } else if (current.onWorkforceAnswer && current.workforce.asks.some((ask) => ask.id === decision.askId)) {
          await current.onWorkforceAnswer(decision);
        }
      },
    }, { current: () => live.current.worldState });
    return port.current.answerFromWorld(answer);
  }, []);
  // The world's Pause chip: the agent's own run key (the run, or one of its children), through the run store's ONE verb.
  const children = snapshot.children;
  const onPause = useCallback((worldAgentId: string, paused: boolean) => {
    const key = runKeyOfWorldAgent(worldAgentId, agentId, runKey, children ?? []);
    if (key !== null) setRunPaused(key, paused);
  }, [agentId, runKey, children]);
  // Only an agent with a run of this world behind it that the kernel can hold here (a workforce agent has none).
  const canPause = useCallback((worldAgentId: string) => {
    return canHoldRun(runKeyOfWorldAgent(worldAgentId, agentId, runKey, children ?? []));
  }, [agentId, runKey, children]);
  return { worldState, onAnswer, onPause, canPause };
}
