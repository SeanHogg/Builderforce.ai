/**
 * ONE extension-host event-loop stall monitor, installed at activation.
 *
 * The webview → extension-host bridge answers on the host's event loop. When a heavy
 * synchronous task (a local-first bind, a knowledge load, a big JSON parse) blocks that
 * loop for seconds, the host cannot answer the webview's request, and the webview only
 * sees it as a `Request "<type>" timed out` — a symptom that named nothing. This monitor
 * samples the loop (reusing the same `perf_hooks.monitorEventLoopDelay` seam the review
 * lag probe uses, `reviewHostLag.ts`) and writes ONE line to the BuilderForce output
 * channel each time a stall crosses {@link STALL_THRESHOLD_MS}, so a slow host is visible
 * on the channel it can actually reach — the output channel, not the blocked webview.
 *
 * Pure apart from the lag sampler (a seam): no `vscode` here.
 */

import { startHostLag, type HostLagMonitor, type LagSampler } from "../knowledge/review/reviewHostLag";

import type { StallProfiler } from "../diagnostics/stallProfiler";
import type { RecordedStall } from "../diagnostics/stallHistory";

/** A block at least this long is CPU-profiled and saved (whole ms). */
export const PROFILE_THRESHOLD_MS = 2_000;

/** A block longer than this is logged (whole ms). */
export const STALL_THRESHOLD_MS = 1_000;

export interface StallLogOptions {
  now?: () => number;
  /** One line per stall (the caller's `logLine`). */
  log: (line: string) => void;
  /** The event-loop sampler (default: node's); a seam for tests. */
  lagSampler?: LagSampler;
  /** The threshold in ms; tests may shorten it. Defaults to {@link STALL_THRESHOLD_MS}. */
  thresholdMs?: number;
  /** The rolling CPU profiler (`diagnostics/stallProfiler.ts`); absent ⇒ stalls are logged without a profile. */
  profiler?: Pick<StallProfiler, "capture">;
  /** A stall at least this long is profiled. Defaults to {@link PROFILE_THRESHOLD_MS}. */
  profileThresholdMs?: number;
  /** Every stall, with its top functions when profiled (feeds Copy diagnostics, `stallHistory.ts`). */
  record?: (stall: RecordedStall) => void;
}

export interface StallMonitor {
  /** The latest reading (whole ms), or undefined when nothing was sampled. */
  read(): { maxMs: number; p99Ms: number; meanMs: number } | undefined;
  /** Sample NOW and log if a new worst-stall crossed the threshold (the interval does this on its own; a test calls it directly). Resolves once the line (with its profile summary) is logged. */
  sample(): Promise<void>;
  dispose(): void;
}

/**
 * Starts ONE loop monitor. While it runs, every block of the event loop longer than
 * `thresholdMs` is logged as one `extension host stalled …` line, with the worst block
 * so far. Returns the monitor; `dispose()` stops sampling.
 */
export function startStallMonitor(opts: StallLogOptions): StallMonitor {
  const thresholdMs = opts.thresholdMs ?? STALL_THRESHOLD_MS;
  const lag: HostLagMonitor = startHostLag(opts.lagSampler);
  let lastLoggedMax = 0;

  const tick = (): Promise<void> => {
    const read = lag.read();
    if (read && read.maxMs >= thresholdMs && read.maxMs > lastLoggedMax) {
      // Log once per stall, not every sample, so a sustained block does not spam the
      // channel. node:perf_hooks' histogram is cumulative since enable(), so without a
      // reset the monitor would only ever log strictly-larger worst-stalls; restart the
      // window to arm the next, even smaller, stall.
      lastLoggedMax = read.maxMs;
      const line = `extension host stalled: ${read.maxMs}ms block (p99 ${read.p99Ms}ms) — the webview may see "Request timed out" while the host is busy`;
      lag.reset();
      if (opts.profiler && read.maxMs >= (opts.profileThresholdMs ?? PROFILE_THRESHOLD_MS)) {
        const maxMs = read.maxMs;
        const at = new Date((opts.now ?? Date.now)()).toISOString();
        return opts.profiler.capture(maxMs).then(
          (capture) => {
            opts.record?.({ at, maxMs, top: capture.top, ...(capture.file ? { file: capture.file } : {}) });
            opts.log([
              line,
              capture.top.length ? ` · top self-time: ${capture.top.join("; ")}` : " · profile held no samples",
              capture.file ? ` · profile=${capture.file}` : capture.writeError ? ` · profile not saved: ${capture.writeError}` : "",
            ].join(""));
          },
          (error: unknown) => {
            opts.record?.({ at, maxMs, top: [] });
            opts.log(`${line} · profile unavailable: ${error instanceof Error ? error.message : String(error)}`);
          },
        );
      }
      opts.record?.({ at: new Date((opts.now ?? Date.now)()).toISOString(), maxMs: read.maxMs, top: [] });
      opts.log(line);
    }
    if (read && read.maxMs < thresholdMs) lastLoggedMax = 0;
    return Promise.resolve();
  };

  // Sample on an interval that itself rides the loop: a blocked loop delays the sample,
  // so the histogram's `max` grows past the threshold only when a real stall happened.
  const timer = setInterval(tick, Math.max(250, Math.floor(thresholdMs / 2)));

  return {
    read: () => lag.read(),
    sample: tick,
    dispose: () => {
      clearInterval(timer);
      lag.stop();
    },
  };
}
