/**
 * A bounded log of one stream's events that can be rewound: the newest events as they came, and everything older folded into
 * `base`, so a long session keeps its early joins and outstanding asks. Pure: no DOM, no I/O.
 */
import type { ProtocolEvent } from "./protocol.js";
import { worldAt } from "./replayHistory.js";
import { reduceWorld } from "./state.js";
import { initialWorld, type WorldState } from "./worldModel.js";

export interface ReplayLog {
  history: readonly ProtocolEvent[];
  /** The world after every event the history no longer holds. */
  base: WorldState;
  /** When the newest of those happened; -Infinity while the history is complete. */
  baseAt: number;
}

export const emptyReplayLog = (base: WorldState = initialWorld()): ReplayLog => ({ history: [], base, baseAt: -Infinity });

/** The log with one more event, holding at most `limit`. An event at or before the last one's `seq` is a repeat: the same log. */
export function appendReplay(log: ReplayLog, event: ProtocolEvent, limit: number): ReplayLog {
  if (event.seq <= (log.history.at(-1)?.seq ?? 0)) return log;
  // Fold evictions so a long run keeps its earlier joins and outstanding asks.
  const oldest = log.history.length >= limit ? log.history[0] : undefined;
  return {
    base: oldest ? reduceWorld(log.base, oldest) : log.base,
    baseAt: oldest?.ts ?? log.baseAt,
    history: [...log.history.slice(1 - limit), event],
  };
}

/** The world as the log had it at `at` (ms). Before the history begins there is nothing left to tell it from: an empty world. */
export function rewindReplay(log: ReplayLog, at: number): WorldState {
  return worldAt(log.history, at, at >= log.baseAt ? log.base : undefined);
}
