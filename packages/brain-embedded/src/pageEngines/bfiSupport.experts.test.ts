import { describe, expect, it, vi } from 'vitest';
import type { LocalCpuSupport, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { BONSAI, gpu, roomyCpu } from '../test/fakeBfi';
import { withDeviceMemory, withExpertPaging } from './bfiSupport';

const withCpu = (cpu: LocalCpuSupport): LocalDeviceSupport => ({ ...gpu, backends: { cpu } });

describe('withExpertPaging', () => {
  it('regression: a native engine that lists its families can read experts from disk', async () => {
    const support = await withExpertPaging(withCpu({ ...roomyCpu, architectures: ['qwen3', 'qwen3moe'] }));
    expect(support.backends?.cpu?.pagesExperts).toBe(true);
    expect(support.supported).toBe(true);
  });

  it('leaves a record as it is with no CPU, one that is not supported, or an engine that lists no families', async () => {
    const sizesOf = vi.fn(async () => ({}));
    for (const support of [gpu, withCpu(roomyCpu), withCpu({ ...roomyCpu, supported: false, architectures: [] })]) {
      expect(await withExpertPaging(support, sizesOf)).toBe(support);
    }
    expect(sizesOf).not.toHaveBeenCalled();
  });

  it('regression: carries what the experts of the downloaded models take', async () => {
    const sizes = { [`local/bfi/${BONSAI}`]: { architecture: 'qwen3moe', totalBytes: 40, memoryBytes: 50, tokenBytes: 4, minBudgetBytes: 8, stepBytes: 2, contextTokens: 8_192 } };
    const support = await withExpertPaging(withCpu({ ...roomyCpu, architectures: ['qwen3moe'] }), async () => sizes);
    expect(support.backends?.cpu).toMatchObject({ pagesExperts: true, expertSizes: sizes });
    expect(support.backends?.cpu).not.toHaveProperty('expertMemory');
  });

  it('regression: carries the person\'s setting for their memory, as they wrote it', async () => {
    const support = await withExpertPaging(withCpu({ ...roomyCpu, architectures: ['qwen3moe'] }), undefined, 'plenty');
    expect(support.backends?.cpu).toMatchObject({ pagesExperts: true, expertMemory: 'plenty' });
  });
});

describe('withDeviceMemory', () => {
  const { deviceMemoryBytes: _known, maxMemoryBytes: _max, ...unreported } = roomyCpu;

  it('fills in the RAM an engine could not read, and the ceiling that follows', () => {
    const cpu = withDeviceMemory(withCpu(unreported), 4 * 1024 ** 3).backends?.cpu;
    expect(cpu?.deviceMemoryBytes).toBe(4 * 1024 ** 3);
    expect(cpu?.maxMemoryBytes).toBe(2 * 1024 ** 3);
  });

  it('keeps what the engine read itself', () => {
    const support = withCpu(roomyCpu);
    expect(withDeviceMemory(support, 1)).toBe(support);
    expect(withDeviceMemory(gpu, 1)).toBe(gpu);
  });
});
