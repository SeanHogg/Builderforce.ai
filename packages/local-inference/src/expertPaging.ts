/**
 * The memory a mixture-of-experts model needs when its experts stay in the model's file and are read
 * from disk as tokens use them. The rule is bfi's own (`bfi-models` `moe/paged_sizes.rs`, `ExpertSizes`),
 * over the figures the engine reads from the file (`BfiEngine.expertSizes`), so the picker and the load agree.
 */
import { EXPERT_GGUF_ARCHITECTURES } from '@builderforce/model-artifact';

/**
 * How the CPU engine keeps the conversation (its K/V cache) of a model with experts; every other model's is f32 there.
 * Such a model is large, and f32 leaves GLM 4.5 Air about 5,600 tokens of the default budget, less than an agent's
 * prompt, where q8_0 leaves about 21,000. The load asks for it, and so does whoever asks the engine what that load takes.
 */
export const EXPERT_KV_DTYPE = 'q8_0';

/** What the experts of one model file take: the engine's `BfiExpertSizes`, for a CPU load with {@link EXPERT_KV_DTYPE}. */
export interface ExpertSizes {
  /** The model's family (`general.architecture`), as its file says it. */
  architecture: string;
  /** All of them in the file. */
  totalBytes: number;
  /** All of them in memory, where some weight types take more. */
  memoryBytes: number;
  /** What one token reads of the file when none of its experts is in memory. */
  tokenBytes: number;
  /** The least memory they can be paged through. */
  minBudgetBytes: number;
  /** What a step of that load takes in memory beside the engine's working set. */
  stepBytes: number;
  /** The context that load serves on this machine: the later `info.contextTokens`. */
  contextTokens: number;
}

/** Whether a model of this family (`general.architecture`) has experts; undefined when the family is not known. */
export function familyHasExperts(architecture: string | null | undefined): boolean | undefined {
  return architecture?.trim() ? EXPERT_GGUF_ARCHITECTURES.includes(architecture) : undefined;
}

/** Whether the model of `row` has experts: the engine found some in its file (`sizes`, by ref), or its family has them. */
export function modelHasExperts(
  row: { ref?: string; requires: { architecture?: string } },
  sizes: Readonly<Record<string, ExpertSizes>> | undefined,
): boolean {
  return Boolean(sizes?.[row.ref ?? ''] || familyHasExperts(row.requires.architecture));
}

/** What a model whose files are `fileBytes` takes in memory with every expert held (no KV cache or working set). */
export function heldWeightBytes(fileBytes: number, experts: ExpertSizes | undefined): number {
  return experts ? fileBytes - experts.totalBytes + experts.memoryBytes + experts.stepBytes : fileBytes;
}

/** What a model that takes `whole` bytes with every expert in memory takes with `budget` for them: `ExpertSizes::others`,
 *  which is what is not an expert, and the budget. With the least budget it is `ExpertSizes::least`. */
export function pagedBytes(whole: number, experts: ExpertSizes, budget: number): number {
  return Math.max(0, whole - experts.memoryBytes) + budget;
}
