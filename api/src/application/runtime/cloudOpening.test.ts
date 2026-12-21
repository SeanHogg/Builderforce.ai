import { expect, it, vi } from 'vitest';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { cloudBenchDriver } from './benchDriver';

import * as routing from './cloudAgent/routing';

vi.mock('../../infrastructure/database/connection', async original => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));

it('regression: only model-bound cloud tasks need learned routing on the first tick', async () => {
  const rank = vi.spyOn(routing, 'resolveLearnedRoutingInputs');
  try {
    const driver = cloudBenchDriver(benchDatabase);
    const signal = new AbortController().signal;
    const greeting = await driver.start({ ...BENCH_READ_ONLY_PROMPT, id: 'greeting', prompt: 'Hello!' }, scriptedBenchModel(), signal);
    expect(greeting.error).toBeUndefined();
    expect(greeting.outcomeText).toContain('Hello!');
    expect(greeting.modelTurns).toEqual({});
    expect(rank).not.toHaveBeenCalled();
    const read = await driver.start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), signal);
    expect(read.error).toBeUndefined();
    expect(rank).toHaveBeenCalledTimes(1);
  } finally {
    rank.mockRestore();
  }
}, 180_000);
