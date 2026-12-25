import { describe, expect, it } from 'vitest';
import { fakeBfi, streaming } from '../test/fakeBfi';
import { BFI_ENGINE_CREATE_TIMEOUT_MS, GpuOpenTimeoutError, createWithinLimit, type AwakeTimer } from './bfiCreate';
import type { BfiEngineInstance } from './bfiEngine';

/** The open's limit counts awake time: a machine that slept while the GPU opened did not wait. */

const MINUTE = 60_000;

/** A clock moved by hand; each `tick` is one firing of the timer, `ms` after the last. */
function handTimer() {
  let time = 0;
  const running = new Set<() => void>();
  const timer: AwakeTimer = {
    now: () => time,
    start(tick) {
      running.add(tick);
      return () => void running.delete(tick);
    },
  };
  return {
    timer,
    running,
    tick(ms: number) {
      time += ms;
      for (const fire of [...running]) fire();
    },
  };
}

function opening() {
  let open!: () => void;
  let refuse!: () => void;
  const { instance } = fakeBfi(streaming);
  const created = new Promise<BfiEngineInstance>((resolve, reject) => {
    open = () => resolve(instance);
    refuse = () => reject(new Error('webgpu_unavailable: no adapter'));
  });
  return { module: fakeBfi(streaming, () => created).module, instance, open, refuse };
}

describe('createWithinLimit', () => {
  it('regression: a machine that slept while the GPU opened keeps the engine that opens just after it wakes', async () => {
    const clock = handTimer();
    const { module, instance, open } = opening();
    const result = createWithinLimit(module, 'webgpu', undefined, clock.timer);
    clock.tick(1_000);
    clock.tick(10 * MINUTE);
    clock.tick(1_000);
    open();
    expect(await result).toBe(instance);
    expect(clock.running.size).toBe(0);
  });

  it('regression: an open that never finishes times out at the limit in awake time, asleep or not in between', async () => {
    const clock = handTimer();
    let failure: unknown;
    const result = createWithinLimit(opening().module, 'webgpu', undefined, clock.timer).catch((e: unknown) => (failure = e));
    clock.tick(10 * MINUTE); // counts as 2 s
    for (let waited = 2_000; waited < BFI_ENGINE_CREATE_TIMEOUT_MS; waited += 1_000) {
      await Promise.resolve();
      expect(clock.running.size).toBe(1);
      clock.tick(1_000);
    }
    await result;
    expect(failure).toBeInstanceOf(GpuOpenTimeoutError);
    expect(clock.running.size).toBe(0);
  });

  it('regression: a refused open leaves no timer', async () => {
    const clock = handTimer();
    const { module, refuse } = opening();
    const result = createWithinLimit(module, 'webgpu', undefined, clock.timer);
    refuse();
    await expect(result).rejects.toThrow('no adapter');
    expect(clock.running.size).toBe(0);
  });
});
