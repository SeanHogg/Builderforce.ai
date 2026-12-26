import { expect, it } from 'vitest';
import { GPU_RETRY_MAX_MS, GPU_RETRY_MS, createGpuRefusals } from './bfiCpuRetry';

/** How long each of `count` refusals in a row keeps the GPU from being asked, in units of the first wait. */
function waits(refusals: ReturnType<typeof createGpuRefusals>, clock: { now: number }, count: number): number[] {
  return Array.from({ length: count }, () => {
    refusals.add('m', 'gpu_out_of_memory');
    const from = clock.now;
    while (refusals.forNow().includes('m')) clock.now += GPU_RETRY_MS;
    return (clock.now - from) / GPU_RETRY_MS;
  });
}

function refusalsAt() {
  const clock = { now: 0 };
  return { clock, refusals: createGpuRefusals(undefined, () => clock.now) };
}

it('regression: each refusal in a row doubles the wait, up to the cap', () => {
  const { clock, refusals } = refusalsAt();
  expect(waits(refusals, clock, 7)).toEqual([1, 2, 4, 8, 16, 16, 16]);
  expect(GPU_RETRY_MAX_MS).toBe(16 * GPU_RETRY_MS);
});

it('regression: a model the CPU cannot take either waits a first wait every time', () => {
  const { clock, refusals } = refusalsAt();
  for (let turn = 0; turn < 5; turn += 1) {
    refusals.add('m', 'gpu_out_of_memory');
    refusals.noCpuFor('m');
    clock.now += GPU_RETRY_MS - 1;
    expect(refusals.forNow()).toEqual(['m']);
    clock.now += 1;
    expect(refusals.forNow()).toEqual([]);
  }
  // A family refused for good is not made to pass.
  refusals.add('family', 'unsupported_architecture');
  refusals.noCpuFor('family');
  expect([...refusals.forGood]).toEqual(['family']);
  expect(refusals.forNow()).toEqual([]);
});

it('regression: a load the GPU took clears the wait, and the next refusal is a first one', () => {
  const { clock, refusals } = refusalsAt();
  waits(refusals, clock, 3);
  refusals.taken('m');
  expect(waits(refusals, clock, 2)).toEqual([1, 2]);
});

it('one model\'s refusals do not lengthen another\'s wait', () => {
  const { clock, refusals } = refusalsAt();
  waits(refusals, clock, 3);
  refusals.add('other', 'gpu_out_of_memory');
  clock.now += GPU_RETRY_MS;
  expect(refusals.forNow()).toEqual([]);
});

it('regression: a later refusal without a sentence clears an earlier GPU message', () => {
  const { clock, refusals } = refusalsAt();
  refusals.add('m', 'gpu_out_of_memory', 'gpu_out_of_memory: old');
  clock.now += GPU_RETRY_MS;
  refusals.add('m', 'a_later_code');
  expect(refusals.messageOf('m')).toBeUndefined();
});
