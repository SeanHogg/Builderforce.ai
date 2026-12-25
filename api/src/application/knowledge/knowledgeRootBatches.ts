/** How a read of many roots is cut into queries: by the rows they answer, and by the number of roots. */

/** Rows one query of a read of many roots answers. A root with more rows than this is read alone, as a read of one root is. */
export const ROWS_PER_QUERY = 5_000;
/** Roots one query names, however few rows they have. */
export const ROOTS_PER_QUERY = 100;
/** Roots read at once (each reads its own R2 objects; a Worker holds six connections). */
export const ROOT_FAN_OUT = 6;

/** `rootIds` in order, cut before a batch would pass either bound. A root absent from `sizes` has no rows. */
export function rootBatches(rootIds: readonly string[], sizes: ReadonlyMap<string, number>): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let rows = 0;
  for (const rootId of rootIds) {
    const size = sizes.get(rootId) ?? 0;
    if (batch.length > 0 && (batch.length === ROOTS_PER_QUERY || rows + size > ROWS_PER_QUERY)) {
      batches.push(batch);
      batch = [];
      rows = 0;
    }
    batch.push(rootId);
    rows += size;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}
