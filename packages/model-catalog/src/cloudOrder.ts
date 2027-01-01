/**
 * The account preference for which cloud funds an unpinned turn — the gateway resolves
 * it (`api/src/application/llm/fundingOrder.ts`) and the web settings card writes it, so
 * both read the words from here.
 *
 *   - `inferred`   — decide from whether a BYO provider is connected (connected ⇒ connected
 *                    accounts first, nothing connected ⇒ free tier first).
 *   - `free_first` — the operator's free tier leads; connected accounts follow it.
 *   - `byo_first`  — connected accounts lead; the plan pool follows them.
 */

/** Ordered gateway vendors for an explicit BYO pool. Empty restores tenant routing. */
export function cleanByoVendors(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id): id is string => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)))].slice(0, 64);
}

/** Restrict existing candidates only. Keep the gateway's model ranking within each account. */
export function orderedByo<T>(items: readonly T[], vendors: readonly string[], vendor: (item: T) => string | undefined): T[] {
  const held = new Map<string, T[]>(vendors.map((id) => [id, []]));
  for (const item of items) {
    const id = vendor(item);
    if (id !== undefined) held.get(id)?.push(item);
  }
  return vendors.flatMap((id) => held.get(id)!);
}

export const CLOUD_ORDERS = ['inferred', 'free_first', 'byo_first'] as const;
export type CloudOrder = (typeof CLOUD_ORDERS)[number];

export function isCloudOrder(value: unknown): value is CloudOrder {
  return typeof value === 'string' && (CLOUD_ORDERS as readonly string[]).includes(value);
}
