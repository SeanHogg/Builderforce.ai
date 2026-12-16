import { describe, expect, it, vi } from 'vitest';

// The runtime tools answer on the executor of a running app; the bench runs none, so the router's one answer is stubbed. The host
// itself (`createRuntimeToolHost`: the schemas the model sees and the name → tool mapping) is the production one.
vi.mock('@/lib/runTarget/runtimeTools/runtimeToolRouter', async (original) => ({
  ...(await original<object>()),
  executeRuntimeTool: async () => ({ ok: false, reason: 'No app is running.' }),
}));

import { CONFORMANCE_ANSWER, type ModelRequest, type ModelTransport } from '@builderforce/agent-run';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import type { BenchModel } from '@builderforce/pipeline-bench/contract';
import { browserWorkerBenchDriver } from './benchDriver';

/** A bench model whose transport records every request it was asked. */
function recordingModel(inner: BenchModel, asked: ModelRequest[]): BenchModel {
  const transport: ModelTransport = { complete: (request, signal) => { asked.push(request); return inner.decorateTransport().complete(request, signal); } };
  return { ...inner, decorateTransport: () => transport };
}

const STATUS_THEN_ANSWER = [
  { content: '', toolCalls: [{ id: 'c1', name: 'runtime_preview_status', arguments: '{}' }] },
  { content: CONFORMANCE_ANSWER },
];

describe('the browser agent worker bench driver (the D1 before-baseline)', () => {
  it("runs the prompt through runOnce on the worker's production runtime tool host and reads the worker loop spans", async () => {
    const asked: ModelRequest[] = [];
    const run = await browserWorkerBenchDriver.start(BENCH_READ_ONLY_PROMPT, recordingModel(scriptedBenchModel(STATUS_THEN_ANSWER), asked), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(run.outcomeText).toBe(CONFORMANCE_ANSWER);
    expect(run.toolCalls.map((c) => c.name)).toEqual(['runtime_preview_status']);
    // The model is offered the worker's own runtime tools, not a bench list.
    expect((asked[0]?.tools ?? []).map((t) => (t as { function: { name: string } }).function.name)).toContain('runtime_preview_status');
    // The worker's own loop, measured: the claim, two model turns, one tool dispatch and the report.
    expect(run.workflow.map((m) => (m.operation ? `${m.stage}:${m.operation}` : m.stage))).toEqual([
      'start', 'kernel:model_request', 'dispatch', 'kernel:model_request', 'settle:host_settle',
    ]);
  });

  it('regression: a tool-calling assistant row reaches the bench model as empty text with its calls (the one row reader)', async () => {
    const asked: ModelRequest[] = [];
    await browserWorkerBenchDriver.start(BENCH_READ_ONLY_PROMPT, recordingModel(scriptedBenchModel(STATUS_THEN_ANSWER), asked), new AbortController().signal);
    const assistant = asked[1]?.messages.find((m) => m.role === 'assistant');
    expect(assistant).toMatchObject({ role: 'assistant', toolCalls: [{ id: 'c1', name: 'runtime_preview_status', arguments: '{}' }] });
    expect(assistant?.content).not.toBe('""');
  });
});
