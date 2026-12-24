/**
 * The per-run reset every run makes as it claims its cell — chat runs (`startRun`) and
 * engine-hosted runs (`startEngineRun`) alike: a fresh error, stream, banners, backstop
 * bookkeeping and abort handle, and an immediate "starting" activity so the surface has
 * something to show between acceptance and the first token. Does not emit; the caller
 * finishes its own setup first.
 */

import { runOutcomeId } from '../runOutcomeReport';
import type { RunCell } from './runCell';
import type { RunKey } from './runTypes';

export function beginRun(c: RunCell, outcomeKey?: RunKey, runId?: string): void {
  c.running = true;
  c.claim = null; // a run that started under a claim consumes it
  c.error = '';
  c.errorAction = null;
  c.streamingText = '';
  c.byoUnresolved = []; // fresh per run — a reconnected account clears the banner
  c.providerCap = [];   // fresh per run — a topped-up account clears the banner
  // Fresh backstop bookkeeping per run (see startRun's finally block).
  c.codeChanged = false;
  c.ticketRecorded = false;
  c.touchedFiles = [];
  c.deltaTicketId = null;
  c.deltaRecordedFiles = [];
  c.deltaCaptureRefused = false;
  c.deltaTitleCount = null;
  c.runTraceFrom = c.trace.length;
  // The previous run's settled trace is its own: a reused cell never shows it for this run.
  c.deliveredTrace = undefined;
  c.codeModel = null;
  c.liveTurn = null;
  c.servedBy = null;
  // The run starts only after the turn's own row was appended to the transcript —
  // the optimistic bubble it carried is spent.
  c.pendingTurn = null;
  c.stoppedTurn = null;
  c.turn = null;
  // A new run begins: any question the previous run settled on is superseded —
  // the user re-engaged (their turn started this run), so nothing is pending.
  c.pendingQuestion = null;
  // The previous run's delegated children were its own: this run lists only the ones it starts.
  c.children = [];
  if (runId) c.runId = runId;
  else if (typeof outcomeKey === 'number') c.runId = runOutcomeId(outcomeKey, Date.now());
  // Fresh abort handle for this run, so Stop can cancel the LLM stream and unwind
  // the loop (a stale, already-aborted controller never bleeds into a new run).
  c.abort = new AbortController();
  // A kernel run can be held at its step boundaries (`runPause.ts`); an engine-hosted run turns this off after `beginRun`.
  c.pausable = true;
  // Show something the instant the run is accepted. Between here and the first
  // token the surface would otherwise have nothing at all to render.
  c.activity = { phase: 'starting', startedAt: Date.now(), step: 0 };
}
