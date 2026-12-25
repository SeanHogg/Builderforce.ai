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

/**
 * The same parse for a table that grows with the vendor list: the prefix is read off the id itself
 * and looked up, so the cost does not depend on how many vendors there are. Every prefix must be
 * one or two whole segments (`cerebras/`, `direct/groq/`) and none may extend another.
 */
export function vendorPrefixParser<V extends string>(
  prefixes: ReadonlyArray<{ prefix: string; vendor: V }>,
): (modelId: string) => { vendor: V; modelId: string } | null {
  const vendorOf = new Map(prefixes.map(({ prefix, vendor }) => [prefix, vendor]));
  return (modelId) => {
    for (let end = modelId.indexOf('/') + 1, segments = 0; end > 0 && segments < 2; end = modelId.indexOf('/', end) + 1, segments++) {
      const vendor = vendorOf.get(modelId.slice(0, end));
      if (vendor) return { vendor, modelId: modelId.slice(end) };
    }
    return null;
  };
}
