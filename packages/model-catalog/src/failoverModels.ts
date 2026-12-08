/**
 * The person's ordered failover list (PRD 51 D3) — ONE owner for its limit and its cleaning,
 * read by the api (the stored preference) and every client (`resolveFailoverPolicy`).
 */

/** The longest failover list kept (a runaway list is never useful and bloats the preference row). */
export const MAX_FAILOVER_MODELS = 10;

/** The longest model id kept. */
const MAX_MODEL_ID_LENGTH = 500;

/**
 * Model ids: trimmed, non-empty, deduplicated in order, `exclude`d, bounded. Anything that is not an
 * array is the empty list. Linear in the input (a Set, never a rescan of the output) and it STOPS once
 * `limit` ids are kept (default {@link MAX_FAILOVER_MODELS}), so an unbounded request body costs one pass.
 */
export function cleanFailoverModelIds(value: unknown, exclude?: string | null, limit: number = MAX_FAILOVER_MODELS): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const id of value) {
    if (seen.size >= limit) break;
    const model = typeof id === 'string' ? id.trim().slice(0, MAX_MODEL_ID_LENGTH) : '';
    if (model && model !== exclude) seen.add(model);
  }
  return [...seen];
}
