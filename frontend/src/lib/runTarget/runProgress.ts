/**
 * A starting run's progress — the ONE stage model the preview's progress list (`PreviewStatus`) and the terminal's
 * narration both read. The run (the workspace's own dev-server path, and the browser run target for a manifest run)
 * reports each stage as it happens; the workspace turns each event into the highlighted step AND a terminal line, so
 * the two can never disagree about where the run is.
 *
 * Pure and dependency-free: a target reports through {@link RunProgress} without knowing who listens.
 */
import type { RunLogLine } from './runTarget';

/** The step a starting run is on — what the preview's progress list highlights. */
export type RunStep = 'preparing' | 'installing' | 'starting';

export type RunStageEvent =
  /** Reading and checking the project's files. */
  | { stage: 'preparing'; what: 'files' }
  /** Mounting the files into the runtime (the workspace's dev-server path). */
  | { stage: 'preparing'; what: 'mounting' }
  /** Booting the in-browser runtime: connecting to its preview relay at `host`; `environment` names a child environment's own runtime. */
  | { stage: 'preparing'; what: 'runtime'; host: string; environment?: string }
  /** `count` files are in the runtime (`environment`: a child environment's). */
  | { stage: 'preparing'; what: 'mounted'; count: number; environment?: string }
  /** Installing packages: a manifest's install service (`serviceId`, its `command`), or the workspace's own install. */
  | { stage: 'installing'; serviceId?: string; command?: string }
  /** Starting a service (`serviceId`, its `command`), or the workspace's own dev server. */
  | { stage: 'starting'; serviceId?: string; command?: string }
  /** A service (or the dev server) is up; `url` where a browser reaches it. */
  | { stage: 'ready'; serviceId?: string; url?: string }
  /** The run stopped at `step` (absent: the step it was on); `serviceId` when one service failed. */
  | { stage: 'failed'; step?: RunStep; serviceId?: string };

/** Where a run reports its progress: its stages, and every line its processes print (verbatim). */
export interface RunProgress {
  stage(event: RunStageEvent): void;
  output(line: RunLogLine): void;
}

/** The step an event puts the run on; `null` = the event does not move it (ready, failed). */
export function runStepOf(event: RunStageEvent): RunStep | null {
  return event.stage === 'ready' || event.stage === 'failed' ? null : event.stage;
}

/**
 * One stable {@link RunProgress} (handed to a run once) that forwards to whoever listens now — the workspace's
 * narration is re-bound when its terminal log changes, the run's reporter is not. It remembers the step the run is on,
 * so a `failed` event without a step names the one it stopped at.
 */
export interface RunProgressFanout {
  /** The workspace's own narration of the run it is driving (never stale: one `run()` at a time). */
  progress: RunProgress;
  /**
   * A new run begins: returns ITS reporter — what a run target's watchers hold for the run's lifetime. Every reporter
   * handed out before goes quiet (a superseded run's late stage or output line never reaches the new run's terminal or
   * marks its services as streamed), and the streamed record starts afresh.
   */
  begin(): RunProgress;
  /** Listen; returns the unsubscribe. */
  listen(listener: RunProgress): () => void;
  /**
   * True when a line of `serviceId`'s output reached a listener during this run (a new run — `begin`, or its
   * `preparing/files` or `preparing/runtime` stage — starts afresh): a failure report need not reprint what is on screen.
   */
  streamed(serviceId: string): boolean;
}

export function createRunProgressFanout(): RunProgressFanout {
  const listeners = new Set<RunProgress>();
  const streamed = new Set<string>();
  let step: RunStep = 'preparing';
  let generation = 0;
  const progress: RunProgress = {
    stage(event) {
      // A child environment's boot (`environment`) is part of the parent's run, not a new one.
      if (event.stage === 'preparing' && (event.what === 'files' || (event.what === 'runtime' && !event.environment))) streamed.clear();
      const next = runStepOf(event);
      if (next) step = next;
      const told = event.stage === 'failed' && !event.step ? { ...event, step } : event;
      listeners.forEach((listener) => listener.stage(told));
    },
    output(line) {
      if (listeners.size > 0 && line.source !== 'runtime') streamed.add(line.serviceId);
      listeners.forEach((listener) => listener.output(line));
    },
  };
  return {
    progress,
    begin() {
      const mine = ++generation;
      streamed.clear();
      return {
        stage: (event) => { if (mine === generation) progress.stage(event); },
        output: (line) => { if (mine === generation) progress.output(line); },
      };
    },
    listen(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    streamed: (serviceId) => streamed.has(serviceId),
  };
}
