import { describe, expect, it, vi } from 'vitest';

// As in benchDriver.test.ts: the bench runs no app, so the runtime router's one answer is stubbed; the tool host is production's.
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', async (original) => ({
  ...(await original<object>()),
  executeRuntimeTool: async () => ({ ok: false, reason: 'No app is running.' }),
}));

import { CONFORMANCE_ANSWER } from '@builderforce/agent-run';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { browserWorkerBenchDriver } from './benchDriver';

describe("the browser agent worker bench driver's efficiency evidence", () => {
  it("regression: the run's delivered trace (the kernel's settled trace, read off the run's cell) reaches the bench run", async () => {
    const model = scriptedBenchModel([
      { content: '', toolCalls: [{ id: 'c1', name: 'runtime_preview_status', arguments: '{}' }] },
      { content: CONFORMANCE_ANSWER },
    ]);
    const run = await browserWorkerBenchDriver.start(BENCH_READ_ONLY_PROMPT, model, new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.trace).toBeDefined();
    expect(Array.isArray(run.trace!.spans)).toBe(true);
    expect(run.trace!.steps).toBeGreaterThanOrEqual(1);
  });
});
