/**
 * Per-step attribution for the performance gate: the event-loop delay of EACH scenario step (so a failing p99/max names the
 * step that caused it) and, with `BF_PERF_PROFILE=1`, a V8 CPU profile of each step summarized to its top self-time functions
 * (`cpuProfileSummary`). Same seam as the overall table (`reviewHostLag.startHostLag`, `monitorEventLoopDelay`).
 */

import { Session } from 'node:inspector';
import { createHistogram, performance } from 'node:perf_hooks';
import { SAMPLE_RESOLUTION_MS } from '../src/knowledge/review/reviewHostLag';
import { tmpdir } from 'node:os';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { writeProfileFile } from '../src/diagnostics/cpuProfileFile';
import { selfTimeText, topSelfTime, type CpuProfile } from '../src/diagnostics/cpuProfileSummary';

export interface StepLag { step: string; p99Ms: number; maxMs: number; meanMs: number; top: string[] }

const TOP_FUNCTIONS = 8;
const SAMPLING_INTERVAL_US = 500;

/** A started CPU profile of this very thread; `stop` resolves the profile or the reason it could not be taken. */
export interface StepProfiler { stop(): Promise<CpuProfile | string> }

function post<T>(session: Session, method: string, params?: object): Promise<T> {
  return new Promise((resolve, reject) => {
    session.post(method, params ?? {}, (error, result) => (error ? reject(error) : resolve(result as T)));
  });
}

export async function startStepProfiler(): Promise<StepProfiler> {
  const session = new Session();
  session.connect();
  await post(session, 'Profiler.enable');
  await post(session, 'Profiler.setSamplingInterval', { interval: SAMPLING_INTERVAL_US });
  await post(session, 'Profiler.start');
  return {
    async stop() {
      try {
        const { profile } = await post<{ profile: CpuProfile }>(session, 'Profiler.stop');
        return profile;
      } catch (error) {
        return `profile unavailable: ${error instanceof Error ? error.message : String(error)}`;
      } finally {
        session.disconnect();
      }
    },
  };
}

/** Measures steps one by one: `measure` runs `work` with a fresh lag window (and a CPU profile when enabled) and records the numbers. */
export function createStepLagMeter(profiling: boolean = process.env.BF_PERF_PROFILE === '1'): {
  measure<T>(name: string, work: () => Promise<T>): Promise<T>;
  readonly rows: readonly StepLag[];
  dispose(): void;
} {
  const rows: StepLag[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    rows,
    dispose: () => clearTimeout(timer),
    async measure(name, work) {
      let profiler: StepProfiler | undefined;
      let startError = '';
      if (profiling) {
        try { profiler = await startStepProfiler(); } catch (error) { startError = `profiler did not start: ${error instanceof Error ? error.message : String(error)}`; }
      }
      // Arm the first sample *before* invoking work. A native histogram reset between steps
      // can miss a synchronous command that returns before its first sample is armed.
      const intervals = createHistogram();
      let finish: (() => void) | undefined;
      let last = performance.now();
      const sample = () => {
        const now = performance.now();
        intervals.record(Math.max(1, Math.round((now - last) * 1e6)));
        last = now;
        if (finish) finish();
        else timer = setTimeout(sample, SAMPLE_RESOLUTION_MS);
      };
      timer = setTimeout(sample, SAMPLE_RESOLUTION_MS);
      try {
        return await work();
      } finally {
        // Wait for the already-scheduled timer. Its interval includes the last turn of work
        // even when a command resolves immediately after blocking.
        await new Promise<void>(resolve => { finish = resolve; });
        const profile = await profiler?.stop();
        if (profile && typeof profile !== 'string') await saveProfile(name, profile);
        const top = startError ? [startError] : typeof profile === 'string' ? [profile] : topSelfTime(profile, TOP_FUNCTIONS).map(selfTimeText);
        const ms = (ns: number) => Math.round(ns / 1e6);
        rows.push({ step: name, p99Ms: ms(intervals.percentile(99)), maxMs: ms(intervals.max), meanMs: ms(intervals.mean), top });
      }
    },
  };
}

/** The raw profile of a step, kept in `BF_PERF_PROFILE_DIR` (default: the temp dir) so a summary line can be traced to its callers. */
async function saveProfile(name: string, profile: CpuProfile): Promise<void> {
  const dir = process.env.BF_PERF_PROFILE_DIR ?? join(tmpdir(), 'bf-perf-profiles');
  try {
    await mkdir(dir, { recursive: true });
    await writeProfileFile(join(dir, `${name.replace(/[^a-z0-9]+/gi, '_')}.cpuprofile`), profile);
  } catch (error) {
    console.error('perf profile was not saved:', error);
  }
}

/** The per-step table (and the top CPU functions of each step when profiled). */
export function formatStepLagTable(rows: readonly StepLag[]): string {
  const width = Math.max(4, ...rows.map((r) => r.step.length));
  const lines = [`${'step'.padEnd(width)}  ${'p99 ms'.padStart(7)}  ${'max ms'.padStart(7)}  ${'mean ms'.padStart(8)}`];
  for (const r of rows) lines.push(`${r.step.padEnd(width)}  ${String(r.p99Ms).padStart(7)}  ${String(r.maxMs).padStart(7)}  ${String(r.meanMs).padStart(8)}`);
  const profiled = rows.filter((r) => r.top.length > 0);
  for (const r of profiled) lines.push(`  top CPU in ${r.step}:`, ...r.top.map((t) => `    ${t}`));
  return lines.join('\n');
}
