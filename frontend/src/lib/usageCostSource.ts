/**
 * How the usage page states where its cost figures come from. Each usage row records a
 * `cost_source` (api `application/llm/usageCostSource.ts`): `billed` is the vendor's own invoiced
 * figure, `estimated` is priced from the catalog, `unpriced` means no price resolved, so its $0 is
 * "unknown", not "free". The dashboard usage endpoint returns the window's requests per source;
 * this turns them into the catalog keys (namespace `llmUsage`) the page renders. PURE.
 */

export type UsageCostSource = 'billed' | 'estimated' | 'unpriced';

/** One group of the window's requests by how their cost was arrived at. */
export interface UsageCostSourceRow {
  costSource: UsageCostSource | null;
  requests: number;
  costUsd: number;
}

export type CostSourceNoteKey = 'costSourceBilled' | 'costSourceEstimated' | 'costSourceMixed' | 'costSourceUnpriced';

export interface CostSourceNote {
  key: CostSourceNoteKey;
  values?: Record<string, number>;
}

/**
 * The sentences that describe the window's costs, in order: one for billed vs estimated, then one
 * for unpriced requests when there are any. With no sourced rows (rows written before the column
 * existed), the costs are catalog estimates.
 */
export function costSourceNotes(rows: readonly UsageCostSourceRow[] | undefined): CostSourceNote[] {
  const count = (source: UsageCostSource) => (rows ?? [])
    .filter((row) => row.costSource === source)
    .reduce((sum, row) => sum + row.requests, 0);
  const billed = count('billed');
  const estimated = count('estimated');
  const unpriced = count('unpriced');

  const notes: CostSourceNote[] = [];
  if (billed > 0 && estimated > 0) notes.push({ key: 'costSourceMixed', values: { billed, total: billed + estimated } });
  else if (billed > 0) notes.push({ key: 'costSourceBilled' });
  else notes.push({ key: 'costSourceEstimated' });
  if (unpriced > 0) notes.push({ key: 'costSourceUnpriced', values: { count: unpriced } });
  return notes;
}
