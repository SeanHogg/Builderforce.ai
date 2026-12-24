import { describe, expect, it } from 'vitest';
import { generateSource, gatewayExampleGenerator, MAX_GENERATED_EXAMPLES, readDatasetExamples } from './generateSource';
import { fakeSourcePorts } from '../datasetFakes.testUtil';
import type { DatasetSourceInput } from './datasetSource';
import type { Env } from '../../../env';

const input = (options: Record<string, unknown>, onStatus?: (m: string) => void): DatasetSourceInput => ({
  tenantId: 7, projectId: 3, name: 'Gen', method: 'lora', options, ...(onStatus ? { onStatus } : {}),
});

describe('generate source (moved from POST /api/ide/datasets/generate)', () => {
  it('regression: asks for 50 examples by default and caps the count at 200', async () => {
    const { ports, state } = fakeSourcePorts({ generated: { ok: true, examples: [{ instruction: 'q', input: '', output: 'a' }] } });
    await generateSource.collect(input({ capabilityPrompt: 'billing' }), ports);
    await generateSource.collect(input({ capabilityPrompt: 'billing', exampleCount: 5_000 }), ports);
    expect(state.generateCalls.map((c) => c.count)).toEqual([50, MAX_GENERATED_EXAMPLES]);
  });

  it('regression: streams the same status line before generating', async () => {
    const statuses: string[] = [];
    const { ports } = fakeSourcePorts({ generated: { ok: true, examples: [{ instruction: 'q', input: '', output: 'a' }] } });
    await generateSource.collect(input({ capabilityPrompt: 'billing', exampleCount: 12 }, (m) => statuses.push(m)), ports);
    expect(statuses).toEqual(['Generating 12 examples']);
  });

  it('regression: keeps the generated rows as instruction/input/output', async () => {
    const { ports } = fakeSourcePorts({ generated: { ok: true, examples: [{ instruction: 'q', input: 'ctx', output: 'a' }] } });
    const out = await generateSource.collect(input({ capabilityPrompt: 'billing' }), ports);
    expect(out).toMatchObject({ ok: true, sourceItems: 1, rows: [{ instruction: 'q', input: 'ctx', output: 'a' }], meta: { capabilityPrompt: 'billing' } });
  });

  it('requires a capability prompt', async () => {
    const out = await generateSource.collect(input({}), fakeSourcePorts().ports);
    expect(out).toMatchObject({ ok: false, code: 'invalid_options' });
  });

  it('regression: readDatasetExamples keeps objects with a non-empty instruction and output', () => {
    expect(readDatasetExamples('nope')).toBeNull();
    expect(readDatasetExamples([{ instruction: 'q', output: 'a' }, { instruction: '', output: 'a' }, 3, { instruction: 'q2', input: 1, output: 'a2' }])).toEqual([
      { instruction: 'q', input: '', output: 'a' },
      { instruction: 'q2', input: '1', output: 'a2' },
    ]);
  });

  it('regression: the gateway generator refuses without a key, with the same message', async () => {
    const generator = gatewayExampleGenerator({} as Env, { executionCtx: undefined, userId: null, requestIp: null, origin: null, userAgent: null });
    expect(await generator.generate(7, 'billing', 5)).toEqual({ ok: false, error: 'OPENROUTER_API_KEY not configured' });
  });
});
