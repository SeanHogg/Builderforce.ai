/**
 * The ONE way a vendor module indexes its static model catalog by id. Every vendor
 * (chat, image, video) used to spell `new Map(CATALOG.map((m) => [m.id, m]))` itself; the
 * result is an immutable lookup built once at module load, never a cache that grows.
 */
export function catalogById<T extends { id: string }>(catalog: readonly T[]): ReadonlyMap<string, T> {
  return new Map(catalog.map((entry) => [entry.id, entry] as const));
}

/** A vendor's `tierFor`: the catalog row's tier, or the vendor's own default for an unlisted id. */
export function tierLookup<T extends string>(catalog: ReadonlyArray<{ id: string; tier: T }>, unlisted: T): (modelId: string) => T {
  const byId = catalogById(catalog);
  return (modelId) => byId.get(modelId)?.tier ?? unlisted;
}
