/**
 * Self-capturing stall profiles. A host stall used to be diagnosed by hunting VS Code's own `exthost-*.cpuprofile`; this
 * records the evidence itself.
 *
 * BOUNDED COST, by design: a sampling profile (5 ms interval, ~1-2% of one core) runs in ROLLING WINDOWS of
 * {@link WINDOW_MS}. Every window the profile is stopped and a new one started, so at most two windows (~40 s of samples,
 * well under a few MB) are ever held, and the profile never grows with uptime. Start-on-lag is not possible: the loop
 * is blocked while the stall runs, so by the time anything can notice it the stall is over and unprofiled. When the stall
 * monitor reports a block, `capture` stops the CURRENT window (it contains the stall, which just ended), saves it
 * (falling back to the previous window when the stall began before the current one), keeps the newest
 * {@link PROFILES_KEPT} files and returns the top self-time functions.
 *
 * No `vscode` here: the inspector session and the clock are parameters, so it is tested without the editor.
 */

import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { yieldToEventLoop } from "@builderforce/agent-tools/knowledge";
import { boundProfile, profileTooLarge, writeProfileFile } from "./cpuProfileFile";
import { topSelfTime, selfTimeText, type CpuProfile } from "./cpuProfileSummary";
import { pruneSnapshots } from "./heapSnapshots";

/** Profile files kept in `diagnostics/`. */
export const PROFILES_KEPT = 5;
/** How long one profiling window runs before it is rotated. */
export const WINDOW_MS = 20_000;
/** Sampling interval, microseconds. */
export const SAMPLING_INTERVAL_US = 5_000;
/** First wait before a failed profiler start is retried; doubles per failure up to {@link MAX_RESTART_BACKOFF_MS}. */
export const RESTART_BACKOFF_MS = 5_000;
export const MAX_RESTART_BACKOFF_MS = 300_000;
/** The host's minimum gap between two captures: stopping a profile serialises it on the event loop, so a burst of stalls must not each pay for one. */
export const MIN_CAPTURE_INTERVAL_MS = 300_000;
export const PROFILE_PREFIX = "stall-";
export const PROFILE_EXTENSION = ".cpuprofile";

/** The slice of `node:inspector`'s `Session` this uses, promisified. */
export interface ProfilerSession {
  post(method: string, params?: object): Promise<unknown>;
  disconnect(): void;
}

export interface StallCapture {
  /** `fn (url:line) 4200ms` entries, largest first. */
  top: string[];
  /** The saved profile; undefined when it could not be written (then `writeError` says why). */
  file?: string;
  writeError?: string;
}

export interface StallProfiler {
  /** Ends the current window and starts the next (the timer calls this; a test calls it directly). */
  rotate(): Promise<void>;
  /** A block of `maxMs` just ended: save the profile around it and summarise it. */
  capture(maxMs: number): Promise<StallCapture>;
  dispose(): void;
}

export interface StallProfilerOptions {
  session: ProfilerSession;
  /** The `diagnostics/` folder under global storage ({@link diagnosticsFolder}). */
  dir: string;
  now?: () => number;
  /** A failure that must be visible (rotation, retention). */
  onError: (error: unknown) => void;
  /** Rotation period; `0` ⇒ no timer (tests rotate by hand). */
  windowMs?: number;
  /** Minimum gap between two captures (a capture inside it is rejected, so its stall line says so). Default 0 = none; the host passes {@link MIN_CAPTURE_INTERVAL_MS}. */
  minCaptureIntervalMs?: number;
}

export const diagnosticsFolder = (storageDir: string): string => join(storageDir, "diagnostics");

interface Window { profile?: CpuProfile; startedAt: number }

/** Adapts `node:inspector`'s callback `Session` (connected to this thread) to {@link ProfilerSession}. */
export async function nodeProfilerSession(): Promise<ProfilerSession> {
  const { Session } = await import("node:inspector");
  const session = new Session();
  session.connect();
  return {
    post: (method, params) => new Promise((resolve, reject) => {
      session.post(method, params ?? {}, (error, result) => (error ? reject(error) : resolve(result)));
    }),
    disconnect: () => session.disconnect(),
  };
}

/** Starts profiling and the rotation timer. Throws when the profiler cannot start (the caller reports it). */
export async function startStallProfiler(opts: StallProfilerOptions): Promise<StallProfiler> {
  const { session, dir } = opts;
  const now = opts.now ?? Date.now;
  let current: Window = { startedAt: now() };
  let previous: Window | undefined;
  let chain: Promise<unknown> = Promise.resolve();
  let disposed = false;
  // One operation at a time: a capture and a rotation both stop and restart the single profiler.
  const serial = <T>(op: () => Promise<T>): Promise<T> => {
    const run = chain.then(op, op);
    chain = run.catch(() => undefined);
    return run;
  };

  await session.post("Profiler.enable");
  await session.post("Profiler.setSamplingInterval", { interval: SAMPLING_INTERVAL_US });
  await session.post("Profiler.start");

  // Whether a profile is being recorded. A failed `Profiler.start` (or `stop`) leaves it false: the next roll retries once the
  // backoff has passed, and the failure is REPORTED once per outage, not on every retry.
  let running = true;
  let retryAt = 0;
  let backoffMs = RESTART_BACKOFF_MS;
  let reported = false;
  const failed = (what: string, error: unknown): void => {
    running = false;
    retryAt = now() + backoffMs;
    backoffMs = Math.min(backoffMs * 2, MAX_RESTART_BACKOFF_MS);
    if (reported) return;
    reported = true;
    opts.onError(new Error(`${what}: ${error instanceof Error ? error.message : String(error)} (retrying with backoff)`));
  };
  const tryStart = async (): Promise<void> => {
    if (running || disposed || now() < retryAt) return;
    try {
      await session.post("Profiler.start");
      running = true;
      reported = false;
      backoffMs = RESTART_BACKOFF_MS;
      current = { startedAt: now() };
    } catch (error) {
      failed("the CPU profiler could not restart", error);
    }
  };

  /** Stops the running window, starts the next, and files the stopped one as `previous`. */
  const roll = async (): Promise<Window> => {
    if (!running) {
      await tryStart();
      return { startedAt: current.startedAt };
    }
    let profile: CpuProfile | undefined;
    try {
      profile = ((await session.post("Profiler.stop")) as { profile?: CpuProfile }).profile;
    } catch (error) {
      failed("the CPU profiler could not stop", error);
      return { startedAt: current.startedAt };
    }
    const stopped: Window = { profile, startedAt: current.startedAt };
    current = { startedAt: now() };
    previous = stopped;
    running = false;
    await tryStart();
    return stopped;
  };

  const rotate = (): Promise<void> => serial(async () => { await roll(); });

  const nextTurn = yieldToEventLoop;

  let lastCaptureAt = Number.NEGATIVE_INFINITY;
  const minGap = opts.minCaptureIntervalMs ?? 0;
  const capture = (maxMs: number): Promise<StallCapture> => serial(async () => {
    if (now() - lastCaptureAt < minGap) throw new Error(`rate-limited: one capture per ${Math.round(minGap / 60_000)} min`);
    lastCaptureAt = now();
    // Nothing synchronous right after the stall beyond the profiler's own stop: let the loop breathe first.
    await nextTurn();
    const endedAt = now();
    const before = previous;
    const stopped = await roll();
    if (!stopped.profile && !running) throw new Error("the CPU profiler is not running (it restarts on a backoff after a failure)");
    // The stall just ended, so it is in the window that was running — unless it began before that window did.
    const stallStart = endedAt - maxMs;
    const picked = stopped.startedAt <= stallStart || !before?.profile ? stopped : before;
    const profile = picked.profile ? boundProfile(picked.profile) : undefined;
    // Summarised from the in-memory profile: no serialisation needed for the log line.
    const result: StallCapture = { top: topSelfTime(profile, 5).map(selfTimeText) };
    if (!profile) return result;
    if (profileTooLarge(profile)) { result.writeError = "the profile is too large to save"; return result; }
    await nextTurn();
    try {
      await mkdir(dir, { recursive: true });
      const file = join(dir, `${PROFILE_PREFIX}${new Date(endedAt).toISOString().replace(/[:.]/g, "-")}-${maxMs}ms${PROFILE_EXTENSION}`);
      await writeProfileFile(file, profile);
      result.file = file;
      await pruneSnapshots(dir, PROFILES_KEPT, opts.onError, PROFILE_PREFIX, PROFILE_EXTENSION);
    } catch (error) {
      result.writeError = error instanceof Error ? error.message : String(error);
    }
    return result;
  });

  const windowMs = opts.windowMs ?? WINDOW_MS;
  const timer = windowMs > 0 ? setInterval(() => { rotate().catch((error: unknown) => { opts.onError(error); }); }, windowMs) : undefined;
  timer?.unref?.();

  return {
    rotate,
    capture,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      if (timer) clearInterval(timer);
      void serial(async () => {
        if (running) await session.post("Profiler.stop");
        await session.post("Profiler.disable");
      }).catch(opts.onError).finally(() => session.disconnect());
    },
  };
}
