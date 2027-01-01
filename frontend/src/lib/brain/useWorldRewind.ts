/**
 * The World as it was: what the shell's `rewind` asks for. At a time, everybody the World knows starts at rest; then the
 * day's recorded activity (`worldReplayStore.ts`, read as it is asked for) and this page's own chat runs (`worldRunLog.ts`)
 * are folded up to that time, in the order they happened, and each actor is stood at the piece or room bound to them.
 *
 * `rewind` is called during a render. It answers from what has been read, starts reading the rest afterwards, and is a new
 * function once more is there, so the shell folds again.
 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { placeCalls, standAtBindings, worldAt, withAsks, type CallPlace, type ProtocolEvent, type ReplayLog, type WorldBinding, type WorldState } from '@builderforce/agent-world';
import type { RecordedReplay } from '@builderforce/knowledge-graph-view';
import { worldReplayApi, type WorldReplayTarget } from '../worldReplayApi';
import { recordedRange } from './recordedRange';
import type { WorldRunLog } from './worldRunLog';
import { createWorldReplayStore, type ReplayDayWindow } from './worldReplayStore';

export interface WorldRewindInput {
  /** Whose recorded activity is replayed; null, only what this page saw happen. */
  target: WorldReplayTarget | null;
  /** The live runs' log (`useWorldRun`). */
  log: Pick<WorldRunLog, 'get' | 'subscribe'>;
  /** Who is in the World whether or not they did anything: the roster the live view starts from. */
  roster: WorldState;
  bindings?: readonly WorldBinding[];
  /** Places the calls of a log that does not know the board (`placeCalls`). Absent: its events name their places. */
  placeOf?: CallPlace | undefined;
}

export interface WorldRewind {
  /** The shell's `rewind`. */
  rewind: (at: number) => WorldState;
  /** What is known of the day `at` is in: where each source's full detail begins, the summaries before it, and whether it is still being read. Null with no target. */
  coverage: (at: number) => Omit<ReplayDayWindow, 'events'> | null;
  /** The recorded days for the shell's timeline, a new object whenever more of them is there. Undefined with no target. */
  recorded: RecordedReplay | undefined;
}

const NO_BINDINGS: readonly WorldBinding[] = [];
const NO_EVENTS: readonly ProtocolEvent[] = [];

/** The roster before anything happened: who they are, and nothing of what they are doing now. */
export function atRest(roster: WorldState): WorldState {
  const agents = roster.agents.map((agent) => {
    const { task: _task, tool: _tool, focus: _focus, objects: _objects, said: _said, saidAt: _saidAt, work: _work, paused: _paused, output: _output, sentTo: _sentTo, ...who } = agent;
    return { ...who, state: 'idle' as const };
  });
  return { ...withAsks(roster, []), agents, files: [], messages: [], said: [], feed: [], pauses: undefined, streams: {} };
}

/** Where a fold up to `at` starts: the roster at rest, and what the run log no longer holds event by event. */
function startAt(rest: WorldState, log: ReplayLog, at: number): WorldState {
  if (at < log.baseAt || log.baseAt === -Infinity) return rest;
  const { base } = log;
  const ran = new Set(base.agents.map((agent) => agent.id));
  return { ...withAsks(rest, base.asks), agents: [...rest.agents.filter((agent) => !ran.has(agent.id)), ...base.agents], files: base.files, pauses: base.pauses, streams: base.streams };
}

/** Two lists that are each in order of time, as one. Events of the same time keep their own list's order. */
export function mergeByTime(recorded: readonly ProtocolEvent[], live: readonly ProtocolEvent[]): readonly ProtocolEvent[] {
  if (!recorded.length) return live;
  if (!live.length) return recorded;
  return [...recorded, ...live].sort((a, b) => a.ts - b.ts);
}

export function useWorldRewind({ target, log, roster, bindings = NO_BINDINGS, placeOf }: WorldRewindInput): WorldRewind {
  // The target by value: a host may write it inline.
  const targetKey = target && JSON.stringify(target.kind === 'project' ? { kind: target.kind, projectId: target.projectId } : { kind: target.kind, sessionId: target.sessionId });
  const store = useMemo(() => {
    if (targetKey === null) return null;
    const wanted = JSON.parse(targetKey) as WorldReplayTarget;
    return createWorldReplayStore((query) => worldReplayApi.read(wanted, query));
  }, [targetKey]);

  const subscribeStore = useCallback((listener: () => void) => store?.subscribe(listener) ?? (() => undefined), [store]);
  const readVersion = useCallback(() => store?.version() ?? 0, [store]);
  const version = useSyncExternalStore(subscribeStore, readVersion, readVersion);
  const live = useSyncExternalStore(log.subscribe, log.get, log.get);
  const rest = useMemo(() => atRest(roster), [roster]);

  // `version` is why it is a new function: the days it reads are the store's.
  const rewind = useMemo(() => {
    let merged: { recorded: readonly ProtocolEvent[]; events: readonly ProtocolEvent[] } | undefined;
    return (at: number): WorldState => {
      const recorded = store?.day(at).events ?? NO_EVENTS;
      if (merged?.recorded !== recorded) merged = { recorded, events: mergeByTime(recorded, live.history) };
      const past = worldAt(merged!.events, at, startAt(rest, live, at));
      return standAtBindings(placeOf ? placeCalls(past, placeOf) : past, bindings);
    };
  }, [store, version, live, rest, bindings, placeOf]);

  const coverage = useMemo(() => (at: number) => {
    if (!store) return null;
    const { from, through, sources, days, loading, error } = store.day(at);
    return { from, through, sources, days, loading, error };
  }, [store, version]);

  const recorded = useMemo(() => (store ? { read: (range) => recordedRange(store.range(range.from, range.to), range), retry: () => store.retry() } satisfies RecordedReplay : undefined), [store, version]);

  return { rewind, coverage, recorded };
}
