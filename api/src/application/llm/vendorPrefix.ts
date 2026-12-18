/** Parse `<prefix><model>` against a vendor-prefix table: the vendor and the un-prefixed id, or null for a bare id.
 *  THE prefix parser of every registry (chat, embeddings, media). */
export function parseVendorPrefixFrom<V extends string>(
  modelId: string,
  prefixes: ReadonlyArray<{ prefix: string; vendor: V }>,
): { vendor: V; modelId: string } | null {
  for (const { prefix, vendor } of prefixes) {
    if (modelId.startsWith(prefix)) return { vendor, modelId: modelId.slice(prefix.length) };
  }
  return null;
}
