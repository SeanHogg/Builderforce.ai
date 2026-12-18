/**
 * Every object under an R2 prefix, across pages. One `list()` returns at most 1000
 * keys, so a caller that reads one page silently loses everything past the 1000th key.
 *
 * Bounded by `maxPages` (default 50 pages, so 50k keys) rather than looping until R2 says
 * it is done: a listing that kept reporting `truncated` must not spin the isolate.
 */
export async function listPrefixObjects(bucket: R2Bucket, prefix: string, maxPages = 50): Promise<R2Object[]> {
  const objects: R2Object[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const listed = await bucket.list(cursor ? { prefix, cursor } : { prefix });
    objects.push(...(listed.objects ?? []));
    cursor = listed.truncated ? listed.cursor : undefined;
    if (!cursor) break;
  }
  return objects;
}
