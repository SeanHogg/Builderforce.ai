/**
 * regression: the cloud bench driver's efficiency evidence carries the trace the run's TERMINAL tick delivered
 * (`CloudLoopResult.evidence.trace`), as it is, through `recorder.noteEfficiency` onto the bench run. Driven through the REAL engine
 * on the PGlite bench database, ticked as the Durable Object ticks it (the harness `benchDriver.test.ts` uses).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../infrastructure/database/connection', async (original) => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));
/** Every tick's result, in order: the last is the terminal tick's. */
const h = vi.hoisted(() => ({ results: [] as Array<{ finished?: boolean; evidence?: { trace?: unknown } }> }));
vi.mock('./cloudAgentEngine', async (original) => {
  const actual = await original<typeof import('./cloudAgentEngine')>();
  return {
    ...actual,
    resolveAgentEngine: (rc: Parameters<typeof actual.resolveAgentEngine>[0]) => {
      const engine = actual.resolveAgentEngine(rc);
      return { id: engine.id, run: async (input: Parameters<typeof engine.run>[0]) => { const result = await engine.run(input); h.results.push(result); return result; } };
    },
  };
});
vi.setConfig({ hookTimeout: 180_000, testTimeout: 180_000 });

import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { cloudBenchDriver } from './benchDriver';

describe('regression: the terminal tick\'s delivered trace reaches the bench run', () => {
  it('run.trace IS the terminal tick\'s result.evidence.trace (not a rebuild, not an earlier tick\'s)', async () => {
    h.results.length = 0;
    const run = await cloudBenchDriver(benchDatabase).start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), new AbortController().signal);
    expect(run.error).toBeUndefined();
    const terminal = h.results.at(-1);
    expect(terminal?.finished).toBe(true);
    const delivered = terminal?.evidence?.trace;
    expect(delivered).toBeDefined();
    expect(run.trace).toEqual(delivered);
    // regression: the cloud writes no per-span row — a MEASURED zero (the trace rides the outcome), never unmeasured.
    expect(run.telemetryWrites).toBe(0);
  });
});
