/**
 * The dataset splits already computed in this isolate, so a second eval of the same dataset
 * (an `evaluate`, then the client's posted eval) neither downloads, parses nor hashes it again.
 *
 * An entry needs no invalidation: `buildDataset` is the only writer of a dataset's JSONL and
 * manifest, writes them once, and names them by a fresh dataset id, so a key always names the same
 * bytes. Tenancy is NOT decided here: `readDatasetSplit` finds the dataset for the tenant first.
 *
 * Bounded twice: {@link MAX_ENTRIES} splits, and none kept that holds more than
 * {@link MAX_ENTRY_CHARS} of the file, so the cache never holds more than their product.
 */
import { Lru } from '@builderforce/code/cache';
import type { Split } from '@builderforce/model-artifact';
import type { ComputedSplit } from './datasetSplit';

export const MAX_ENTRIES = 4;
export const MAX_ENTRY_CHARS = 2_000_000;

export class DatasetSplitCache {
  private readonly splits = new Lru<ComputedSplit>(MAX_ENTRIES);

  get(r2Key: string, side: Split): ComputedSplit | undefined {
    return this.splits.get(keyOf(r2Key, side));
  }

  /** Keep `split`, whose rows are about `chars` characters of the JSONL; a larger one is not kept. */
  keep(r2Key: string, side: Split, split: ComputedSplit, chars: number): void {
    if (chars <= MAX_ENTRY_CHARS) this.splits.set(keyOf(r2Key, side), split);
  }
}

const keyOf = (r2Key: string, side: Split): string => `${side}:${r2Key}`;
