import { describe, expect, it, vi } from 'vitest';
import { formatLocalModelRef, localCatalogModel, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';

// The real controller, but every decision it hands out is deep-frozen: any in-place edit
// of the controller's plan throws.
vi.mock('../execution/adaptive/controller', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../execution/adaptive/controller')>();
  const freeze = <T>(value: T): T => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      for (const inner of Object.values(value)) freeze(inner);
    }
    return value;
  };
  return {
    ...actual,
    createAdaptiveController: (...args: Parameters<typeof actual.createAdaptiveController>) => {
      const real = actual.createAdaptiveController(...args);
      return { ...real, decide: (...a: Parameters<typeof real.decide>) => freeze(real.decide(...a)) };
    },
  };
});

import { createBfiBackendAdvisor } from './bfiBackendAdvisor';

const GIB = 1024 ** 3;
const row = localCatalogModel(formatLocalModelRef('bfi', 'bonsai-1.7b-q1_0'))!;
const cpu = { supported: true, simd: true, threads: 1, kvBudgetBytes: 512 * 1024 ** 2, maxMemoryBytes: 4 * GIB, deviceMemoryBytes: 16 * GIB };
const both: LocalDeviceSupport = { supported: true, f16: false, maxBufferBytes: 2 ** 28, backends: { cpu } };

describe('bfi backend advisor does not mutate the controller plan', () => {
  it('regression: overriding the plan (window too small) leaves the controller\'s plan untouched', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const advisor = createBfiBackendAdvisor({ controller: { cpuOnly: true } });
    const body = { model: 'bonsai-1.7b-q1_0', messages: [{ role: 'user', content: 'x'.repeat(4_000) }], stream: true };
    // Would throw on assignment to the frozen plan if the advisor edited it in place.
    const placement = await advisor.place(row, both, body, async (backend) => (backend === 'cpu' ? 64 : 100_000));
    expect(placement.fit).toEqual({ fits: true, backend: 'webgpu' });
    for await (const _ of placement.observe((async function* () {})())) void _;
  });
});
