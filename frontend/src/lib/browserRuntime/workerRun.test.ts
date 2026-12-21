import { expect, it } from 'vitest';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { browserWorkerBenchDriver } from './benchDriver';

it('regression: worker greeting uses the shared opening and records events without a model call', async () => {
  const run = await browserWorkerBenchDriver.start(
    { ...BENCH_READ_ONLY_PROMPT, id: 'greeting', prompt: 'Hello' }, scriptedBenchModel([]), new AbortController().signal,
  );
  expect(run.error).toBeUndefined();
  expect(run.recording).toBe('events');
  expect(run.workflow.some(span => span.stage === 'opening')).toBe(true);
  expect(run.modelTurns).toEqual({});
  expect(run.outcomeText).toBeTruthy();
});
