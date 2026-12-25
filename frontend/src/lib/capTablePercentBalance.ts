/**
 * Do a cap table's percentages balance, INCLUDING the pool?
 *
 * `capTable.holders[].percent` is each holding's share of the fully diluted total, so
 * the holders alone never reach 100 while any pool is unallocated — the pool is the
 * missing row, and it is added here as one so the question asked is the one the
 * spec's prose states ("must total ~100 including the pool"). Null when no row
 * carries a percent at all: a board saved before the column existed is not judged.
 *
 * The ONE check, read by the card's `ownershipCheck` derive (`founderObjects.ts`) and by
 * the projection that writes the column (`capTableFieldsFrom`, `canvasEquityTools.ts`), so
 * the writer and the reader cannot disagree about what "balanced" means. A leaf module, so
 * the equity tools read it without importing the whole founder spec table.
 */
import { percentBalance } from './canvasMoney';

export function capTablePercentBalance(
  holders: readonly Record<string, unknown>[],
  poolUnallocated: number,
  fullyDiluted: number,
): ReturnType<typeof percentBalance> | null {
  const holderPercents = percentBalance(holders, 'percent');
  if (!holderPercents.counted) return null;
  const poolPercent = fullyDiluted > 0 ? (poolUnallocated / fullyDiluted) * 100 : 0;
  return percentBalance([...holders, { percent: poolPercent }], 'percent');
}
