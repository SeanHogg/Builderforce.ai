/**
 * The memory a mixture-of-experts model needs when its experts stay in the model's file and are read
 * from disk as tokens use them. The rule is bfi's own (`bfi-models` `moe/paged_sizes.rs`, `ExpertSizes`),
 * over the figures the engine reads from the file (`BfiEngine.expertSizes`), so the picker and the load agree.
 */
import { EXPERT_GGUF_ARCHITECTURES } from '@builderforce/model-artifact';

/** What the experts of one model file take: the engine's `BfiExpertSizes`. */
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
  /** What a step of the model takes in memory beside the engine's working set. */
  stepBytes: number;
}

/** Whether a model of this family (`general.architecture`) has experts; undefined when the family is not known. */
export function familyHasExperts(architecture: string | null | undefined): boolean | undefined {
  return architecture?.trim() ? EXPERT_GGUF_ARCHITECTURES.includes(architecture) : undefined;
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
