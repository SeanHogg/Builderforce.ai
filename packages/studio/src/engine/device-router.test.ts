import { afterEach, describe, expect, it, vi } from 'vitest';
import { probeDevice, hasWebGPUSupport } from './device-router';

function fakeDevice(lost: Promise<{ reason?: string; message?: string }>) {
  return { lost };
}

function stubGpu(opts: { limits?: Record<string, number>; device?: unknown; requestDevice?: () => Promise<unknown> }) {
  const requestDevice = vi.fn(opts.requestDevice ?? (async () => opts.device));
  const adapter = {
    limits: opts.limits ?? { maxBufferSize: 4_294_967_296, maxStorageBufferBindingSize: 4_294_967_296 },
    features: new Set<string>(),
    info: { vendor: 'nvidia', architecture: 'ada', device: 'rtx' },
    requestDevice,
  };
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => adapter } });
  return { requestDevice };
}

afterEach(() => vi.unstubAllGlobals());

describe('device-router', () => {
  it('regression: hasWebGPUSupport reflects navigator.gpu via the memory-engine probe', () => {
    vi.stubGlobal('navigator', {});
    expect(hasWebGPUSupport()).toBe(false);
    vi.stubGlobal('navigator', { gpu: {} });
    expect(hasWebGPUSupport()).toBe(true);
  });

  it('regression: webgpu device is requested with limits capped at 2 GiB and labelled from the adapter', async () => {
    const { requestDevice } = stubGpu({ device: fakeDevice(new Promise(() => undefined)) });
    const probed = await probeDevice('webgpu');
    expect(probed?.kind).toBe('webgpu');
    expect(probed?.label).toBe('nvidia ada rtx');
    expect(requestDevice).toHaveBeenCalledWith({
      requiredLimits: { maxBufferSize: 2_147_483_648, maxStorageBufferBindingSize: 2_147_483_648 },
    });
  });

  it('regression: a rejected requestDevice reads as no device', async () => {
    stubGpu({ requestDevice: async () => { throw new Error('nope'); } });
    expect(await probeDevice('webgpu')).toBeNull();
  });

  it('regression: onDeviceLost fires for a real loss and not for destroy()', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const lostCb = vi.fn();
    stubGpu({ device: fakeDevice(Promise.resolve({ reason: 'unknown', message: 'gpu reset' })) });
    await probeDevice('webgpu', { onDeviceLost: lostCb });
    await Promise.resolve();
    await Promise.resolve();
    expect(lostCb).toHaveBeenCalledTimes(1);

    const destroyedCb = vi.fn();
    stubGpu({ device: fakeDevice(Promise.resolve({ reason: 'destroyed' })) });
    await probeDevice('webgpu', { onDeviceLost: destroyedCb });
    await Promise.resolve();
    await Promise.resolve();
    expect(destroyedCb).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('regression: webnn label is rebuilt from the accepted device type', async () => {
    const createContext = vi.fn(async ({ deviceType }: { deviceType: string }) => {
      if (deviceType === 'npu') throw new Error('no npu');
      return { ctx: true };
    });
    vi.stubGlobal('navigator', { ml: { createContext } });
    const probed = await probeDevice('webnn');
    expect(probed?.label).toBe('WebNN (GPU)');
    expect(probed?.mlContext).toEqual({ ctx: true });
  });
});
