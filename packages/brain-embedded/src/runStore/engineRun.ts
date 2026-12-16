/**
 * Hosting a run that is not a chat's — the ONE run store for every agent turn in the
 * product. A chat's run (`startRun`) composes the Brain loop; a canvas turn composes the
 * canvas loop (board snapshot, proposal staging, the authoring and recovery ladders).
 * Both drive the one kernel (`@builderforce/agent-loop`); this is where the second one
 * gets the same CELL the first lives in:
 *
 *   - single-flight per key — a second start while one runs is refused, so two mounted
 *     surfaces (the Chat lens and the board dock) can never double-fire a turn;
 *   - the run outlives the component that started it (navigation, lens switches);
 *   - Stop (`stopRun`), the confirmation gate (`requestRunConfirm` / `resolveRunConfirm`,
 *     rendered by the shared ToolConfirmBar), the live trace and in-flight activity,
 *     and a thrown error's actionable verdict (`chatErrorAction`) — observed through the
 *     same snapshot (`subscribeRun` / `getRunSnapshot`) every chat surface renders.
 *
 * The engine owns its own persistence (a canvas session writes its own timeline), so
 * nothing here writes to a chat.
 */

import type { BrainTraceEvent } from '../brainTriage';
import { chatErrorAction } from '../chatError';
import type { BrainMessage } from '../types';
import type { BrainRunActivity } from '../runActivity';
import { emit, emitStreaming, getCell, pushTrace, recordAppended, recordRunFailure, setActivity } from './runCells';
import { beginRun } from './beginRun';
import { requestRunConfirm } from './runControl';
import type { RunKey } from './runTypes';

/** What an engine reports into, and asks through, its run cell. */
export interface RunEngineControl {
  /** Aborted by `stopRun(key)` — every await the engine makes should honour it. */
  readonly signal: AbortSignal;
  /** Record a completed step on the live trace. */
  trace(event: BrainTraceEvent): void;
  /** Ask the human about one tool call; resolves false on decline or Stop. */
  confirm(req: { name: string; args: unknown }): Promise<boolean>;
  /** Name the turn by the id the host records it under (`snapshot.turn.id`). */
  correlate(id: string): void;
  /** Append streamed reply text to the live bubble (repaints coalesce to a frame). */
  text(delta: string): void;
  /**
   * Splice a reply the engine's host has just persisted into the transcript (`appended`) and close the live bubble it
   * was streamed in. A chat-keyed engine (a local ACP agent answering in a Brain chat) persists through its own port.
   */
  append(message: BrainMessage): void;
  /**
   * Publish what the run is doing RIGHT NOW (`thinking`, a tool, between turns) — the same live
   * activity a chat run publishes. `beginRun` opens it as `starting`; an engine that never calls this
   * leaves the surface reading "Starting…" for the whole run. `null` clears it. Ignored after Stop.
   */
  activity(next: BrainRunActivity | null): void;
}

/** A run's body. Resolve when the turn is settled; throw to surface an error. */
export type BrainRunEngine = (control: RunEngineControl) => Promise<void>;

/**
 * Start an engine-hosted run on `key`. Returns false (and runs nothing) when a run is
 * already in flight on that key. A throw that is not a Stop becomes the cell's error,
 * with its actionable verdict, and a durable trace row.
 */
export async function startEngineRun(key: RunKey, engine: BrainRunEngine): Promise<boolean> {
  const c = getCell(key);
  if (c.running) return false;
  // An engine's trace is ONE turn's: the canvas keeps each turn's steps on its own
  // record (the chat object), so the live trace starts empty rather than carrying the
  // session's earlier turns the way a chat cell does for triage.
  c.trace = [];
  beginRun(c);
  // No step boundary of the kernel holds an engine's turn: it offers no Pause, and a hold taken before it began (a child listed
  // under a paused owner) is let go rather than reading "Paused" over a turn that runs anyway.
  c.pausable = false;
  c.pause.resume();
  c.turn = { id: null, startedAt: Date.now() };
  emit(c);
  const signal = c.abort!.signal;
  const control: RunEngineControl = {
    signal,
    trace: (event) => pushTrace(c, event),
    confirm: (req) => requestRunConfirm(key, req),
    correlate: (id) => { if (c.turn && !signal.aborted) { c.turn = { ...c.turn, id }; emit(c); } },
    text: (delta) => {
      if (signal.aborted || !delta) return;
      c.streamingText += delta;
      emitStreaming(c);
    },
    append: (message) => {
      c.streamingText = '';
      recordAppended(c, message);
      emit(c);
    },
    activity: (next) => { if (!signal.aborted) setActivity(c, next); },
  };
  try {
    await engine(control);
  } catch (e) {
    if (!signal.aborted) {
      c.error = e instanceof Error ? e.message : 'Reply failed';
      c.errorAction = chatErrorAction(e);
      recordRunFailure(c, 'agent.run', c.error);
    }
  } finally {
    c.running = false;
    c.streamingText = '';
    c.abort = null;
    c.activity = null;
    c.turn = null;
    c.pendingConfirm = null;
    c.confirmResolver = null;
    emit(c);
  }
  return true;
}
