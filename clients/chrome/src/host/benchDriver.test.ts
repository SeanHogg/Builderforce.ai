import { afterEach, describe, expect, it } from 'vitest';
import { resetBrainRunStore } from '@seanhogg/builderforce-brain-embedded';
import { CONFORMANCE_ANSWER } from '@builderforce/agent-run';
import { recordingStreamModel, scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_MEMORY_PROMPT, BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { rovrBenchDriver } from './benchDriver';

/** The read-only prompt as Rovr answers it: its own tab lister (no tabs are open), then prose. */
const listTabsThenAnswer = () => scriptedBenchModel([
  { content: '', toolCalls: [{ id: 'c1', name: 'browser_list_tabs', arguments: '{}' }] },
  { content: CONFORMANCE_ANSWER },
]);

afterEach(() => resetBrainRunStore());

describe("Rovr's bench driver", () => {
  it("runs the prompt through the conversation's request and launch, on Rovr's production catalog, and reads the spans from the run cell", async () => {
    const run = await rovrBenchDriver.start(BENCH_READ_ONLY_PROMPT, listTabsThenAnswer(), new AbortController().signal);
    expect(run.surface).toBe('rovr');
    expect(run.error).toBeUndefined();
    expect(run.workflow.length).toBeGreaterThan(0);
    expect(run.toolCalls.map((c) => c.name)).toEqual(['browser_list_tabs']);
    expect(run.outcomeText).toContain(CONFORMANCE_ANSWER);
  });

  it('regression: a Stop pressed before the run started answers as the conversation does, with no model turn', async () => {
    const controller = new AbortController();
    controller.abort();
    const run = await rovrBenchDriver.start(BENCH_READ_ONLY_PROMPT, listTabsThenAnswer(), controller.signal);
    expect(Object.values(run.modelTurns).reduce((a, b) => a + b, 0)).toBe(0);
    expect(run.toolCalls).toEqual([]);
  });

  it("regression: the prompt's memory reaches the run through the conversation's project-memory port", async () => {
    const asked: string[] = [];
    const run = await rovrBenchDriver.start(BENCH_MEMORY_PROMPT, recordingStreamModel(scriptedBenchModel([{ content: 'release/next' }]), asked), new AbortController().signal);
    expect(run.error).toBeUndefined();
    expect(asked[0]).toContain(BENCH_MEMORY_PROMPT.memory![0]!.text);
  });
});
