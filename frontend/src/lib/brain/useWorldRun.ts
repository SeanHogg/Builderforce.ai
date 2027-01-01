import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createAskPort, initialWorld, type AskDecision, type WorldState } from '@builderforce/agent-world';
import { canHoldRun, getRunSnapshot, resolveRunConfirm, setRunPaused, useRunSnapshot, type RunKey } from '@seanhogg/builderforce-brain-embedded';
import { useRunChildTick } from './worldRunChildren';
import { foldRunFacts, worldRunFacts, type WorldToolPlaceOf } from './worldRunFacts';
import { createWorldRunLog } from './worldRunLog';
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

export type { WorldToolPlaceOf } from './worldRunFacts';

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
  // What the run says of the World: the live view folds it whole, the log keeps each fact once.
  const facts = useMemo(
    () => (runKey === null || !present ? [] : worldRunFacts({ agentId, snapshot, inRun, held, ask: ticket && askId ? { id: askId, ts: ticket.ts } : undefined, placeOf })),
    [runKey, present, agentId, snapshot, inRun, held, ticket, askId, childTick, placeOf],
  );
  const worldState = useMemo(() => {
    if (!facts.length) return workforce;
    const state = foldRunFacts(workforce, facts);
    return pauses.length ? { ...state, pauses: [...pauses] } : state;
  }, [workforce, facts, pauses]);
  // The run's log, for scrubbing back (`useWorldRewind`): recorded after commit, so a render that was thrown away leaves no event.
  const log = useMemo(() => createWorldRunLog(`run:${runKey}`), [runKey]);
  const runId = snapshot.turn ? String(snapshot.turn.startedAt) : undefined;
  useLayoutEffect(() => { log.observe(facts, undefined, inRun ? { agentId, ...(runId ? { id: runId } : {}) } : undefined); }, [log, facts, inRun, agentId, runId]);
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
  return { worldState, onAnswer, onPause, canPause, log };
}
