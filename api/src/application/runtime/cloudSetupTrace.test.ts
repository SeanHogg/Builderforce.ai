import { expect, it, vi } from 'vitest';
import { BENCH_READ_ONLY_PROMPT } from '@builderforce/pipeline-bench/driver-kit';
import { scriptedBenchModel } from '@builderforce/pipeline-bench/scripted-model';
import { benchDatabase } from './__fixtures__/benchDatabase';
import { cloudBenchDriver } from './benchDriver';

vi.mock('../../infrastructure/database/connection', async original => (await import('./__fixtures__/benchDatabase')).withBenchCore(await original<object>()));

it('regression: cloud records the full setup interval once across durable ticks', async () => {
  const run = await cloudBenchDriver(benchDatabase).start(BENCH_READ_ONLY_PROMPT, scriptedBenchModel(), new AbortController().signal);
  expect(run.error).toBeUndefined();
  const setup = run.workflow.filter(span => span.stage === 'surface').sort((a, b) => a.startedAt - b.startedAt || Number(a.id.split(':').at(-1)) - Number(b.id.split(':').at(-1)));
  expect(setup.map(span => span.operation)).toEqual([
    'host_policy_gates', 'host_identity_bind', 'host_model_setup', 'host_grounding', 'host_tool_catalog', undefined,
  ]);
  for (let i = 1; i < setup.length; i++) expect(setup[i]!.startedAt).toBe(setup[i - 1]!.endedAt);
  expect(run.workflow.filter(span => span.stage === 'route')).toHaveLength(1);
  expect(run.workflow.filter(span => span.operation === 'host_settle')).toHaveLength(1);
}, 180_000);
