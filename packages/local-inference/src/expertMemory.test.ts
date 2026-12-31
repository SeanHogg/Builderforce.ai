import { describe, expect, it } from 'vitest';
import { isDefaultExpertMemory, placeExperts, type ExpertPlan } from './expertMemory.js';

/** The setting for the experts' memory, in bfi's spelling (`expert_memory/setting.rs`). The three cases are in `fitExperts.test.ts`. */
const experts = { architecture: 'qwen3moe', totalBytes: 1e15, memoryBytes: 1e15, tokenBytes: 1, minBudgetBytes: 1, stepBytes: 0, contextTokens: 8_192 };

/** Whether `setting` is read as exactly `bytes`: they fit under a ceiling of as many, and not under one less. */
const readAs = (setting: string | number, bytes: number): boolean => {
  const place = (ceiling: number) => placeExperts({ setting, whole: experts.memoryBytes, ceiling, fitsWhole: false, experts } satisfies ExpertPlan);
  return place(bytes) === 'disk' && place(bytes - 1) === 'refused';
};

describe('the memory for experts', () => {
  it('nobody chose: unset, blank or auto. A setting the engine cannot read is a choice, so it reaches the engine', () => {
    for (const setting of [undefined, '', '  ', 'auto', ' AUTO ']) expect(isDefaultExpertMemory(setting)).toBe(true);
    for (const setting of ['all', '24GiB', 4096, 'plenty']) expect(isDefaultExpertMemory(setting)).toBe(false);
  });

  it.each([
    ['24GiB', 24 * 1024 ** 3],
    ['1.5 gib', 1.5 * 1024 ** 3],
    ['512MiB', 512 * 1024 ** 2],
    ['8KiB', 8192],
    ['2TiB', 2 * 1024 ** 4],
    ['24GB', 24e9],
    ['3mb', 3e6],
    ['4096', 4096],
    ['4096b', 4096],
    [4096, 4096],
  ])('reads the size %s as the engine does', (setting, bytes) => {
    expect(readAs(setting, bytes)).toBe(true);
  });
});
