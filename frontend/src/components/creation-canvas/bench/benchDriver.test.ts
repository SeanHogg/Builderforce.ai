// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetBrainRunStore } from '@seanhogg/builderforce-brain-embedded';
import { CONFORMANCE_ANSWER } from '@builderforce/agent-run';
import { recordingStreamModel, scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_MEMORY_PROMPT, BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import type { BenchModel, BrainStreamLike, BrainStreamOptions } from '@builderforce/pipeline-bench/contract';

// The browser-bound edges the canvas turn reaches (the gateway configs, the MCP catalog read, the on-device tasks and the outcome
// door), as the canvas's own request tests stub them; the turn itself (request, `startRun`, the run) is real.
vi.mock('@/lib/canvasToolCatalog', () => ({ loadCanvasToolCatalog: async (_p: unknown, actions: unknown[]) => ({ actions, wireToolNames: [] }) }));
vi.mock('@/lib/brain/runtime', () => ({ brainConfig: {} }));
vi.mock('@/lib/brain/guestRuntime', () => ({ guestBrainConfig: {} }));
vi.mock('@/lib/brain/onDeviceTasks', () => ({ browserOnDeviceTasks: () => undefined }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: async () => undefined }));

import { canvasBenchDriver } from './benchDriver';

/** The read-only prompt as the canvas answers it: its own whole-board reader, then prose. */
const readBoardThenAnswer = () => scriptedBenchModel([
  { content: '', toolCalls: [{ id: 'c1', name: 'canvas_read_snapshot', arguments: '{}' }] },
  { content: CONFORMANCE_ANSWER },
]);

afterEach(() => resetBrainRunStore());

describe('the canvas bench driver', () => {
  it('runs the read-only prompt through runCreationCanvasAi on the guest board\'s production vocabulary and reads the run cell spans', async () => {
    const run = await canvasBenchDriver.start(BENCH_READ_ONLY_PROMPT, readBoardThenAnswer(), new AbortController().signal);
    expect(run.surface).toBe('canvas');
    expect(run.error).toBeUndefined();
    expect(run.workflow.length).toBeGreaterThan(0);
    expect(run.toolCalls.map((c) => c.name)).toEqual(['canvas_read_snapshot']);
    expect(run.outcomeText).toContain(CONFORMANCE_ANSWER);
  });

  it('regression: a Stop pressed mid-run ends the turn as stopped, not as a failure, and no tool runs after it', async () => {
    const controller = new AbortController();
    const inner = readBoardThenAnswer();
    // The bench presses Stop at the first model request: the turn's own abort reaches that request.
    const model: BenchModel = {
      ...inner,
      decorateStream: <O extends BrainStreamOptions>(): BrainStreamLike<O> => async (opts, handlers) => {
        controller.abort();
        return inner.decorateStream<O>()(opts, handlers);
      },
    };
    const run = await canvasBenchDriver.start(BENCH_READ_ONLY_PROMPT, model, controller.signal);
    expect(run.error).toBeUndefined();
    expect(run.toolCalls).toEqual([]);
    expect(run.outcomeText).toBe('');
  });

  it('regression: a model that fails fails the run, with the failure as its error', async () => {
    const model: BenchModel = {
      ...readBoardThenAnswer(),
      decorateStream: <O extends BrainStreamOptions>(): BrainStreamLike<O> => async () => { throw new Error('gateway down'); },
    };
    const run = await canvasBenchDriver.start(BENCH_READ_ONLY_PROMPT, model, new AbortController().signal);
    expect(run.error).toBeTruthy();
    expect(run.outcomeText).toBe('');
  });

  it("regression: the prompt's memory reaches the turn through the canvas's project-memory port", async () => {
    const asked: string[] = [];
    const run = await canvasBenchDriver.start(BENCH_MEMORY_PROMPT, recordingStreamModel(scriptedBenchModel([{ content: 'release/next' }]), asked), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(asked[0]).toContain(BENCH_MEMORY_PROMPT.memory![0]!.text);
  });
});
