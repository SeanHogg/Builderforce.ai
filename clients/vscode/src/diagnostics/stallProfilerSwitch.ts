/**
 * The on/off switch of the stall profiler (`builderforce.diagnostics.stallProfiler`), read LIVE: `sync()` starts the profiler
 * when the setting is on and none runs, and stops it when the setting is off. No `vscode` here — the setting reader and the
 * profiler factory are parameters, so it is tested without the editor.
 */

import type { StallCapture, StallProfiler } from "./stallProfiler";

export const STALL_PROFILER_SETTING = { section: "builderforce.diagnostics", key: "stallProfiler" } as const;

export interface StallProfilerSwitchOptions {
  /** The setting's current value (default OFF: profiling is opt-in diagnostics). */
  enabled: () => boolean;
  /** Starts a profiler; throws when it cannot. */
  start: () => Promise<StallProfiler>;
  /** A profiler that could not start: reported, and stalls are logged without a profile. */
  onUnavailable: (error: unknown) => void;
}

export interface StallProfilerSwitch {
  /** Re-reads the setting: starts or stops the profiler to match it. */
  sync(): void;
  /** The profiler seam the stall monitor takes; rejects (so the stall line says why) while the profiler is off or not running. */
  readonly profiler: { capture(maxMs: number): Promise<StallCapture> };
  dispose(): void;
}

export function createStallProfilerSwitch(opts: StallProfilerSwitchOptions): StallProfilerSwitch {
  let profiler: StallProfiler | undefined;
  let starting = false;
  let disposed = false;

  const sync = (): void => {
    if (disposed) return;
    if (!opts.enabled()) {
      profiler?.dispose();
      profiler = undefined;
      return;
    }
    if (profiler || starting) return;
    starting = true;
    opts.start().then(
      (started) => {
        starting = false;
        // The setting may have flipped, or the extension closed, while it started.
        if (disposed || !opts.enabled()) started.dispose(); else profiler = started;
      },
      (error: unknown) => { starting = false; opts.onUnavailable(error); },
    );
  };

  return {
    sync,
    profiler: {
      capture: (maxMs) => (profiler
        ? profiler.capture(maxMs)
        : Promise.reject(new Error(opts.enabled() ? "the CPU profiler is not running" : "the CPU profiler is turned off (builderforce.diagnostics.stallProfiler)"))),
    },
    dispose: () => { disposed = true; profiler?.dispose(); profiler = undefined; },
  };
}
