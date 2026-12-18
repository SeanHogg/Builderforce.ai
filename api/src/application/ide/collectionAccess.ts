/**
 * Who may use a site collection that server conversion owns (HOST-G015) — THE rule,
 * applied by the datastore (`siteData.ts`) to the collection row it has ALREADY loaded
 * for the read or write, so it costs no extra query on the request path.
 *
 *   • M5 — a collection conversion created (`created_by_conversion`) is written only by
 *     the project's handlers: the ingress `dataWrite` step and the self-hosted write
 *     endpoint, both through `backend/siteCollectionWriter.ts`. The public form endpoint
 *     (`POST /__api/collections/<name>`) refuses it even while it accepts writes — those
 *     writes are open for the converted handlers, not for anyone who can post a form.
 *   • L6 — a handler binds a `srv-` name only to a row conversion created. A `srv-`
 *     collection someone else made is never what a converted handler meant, so a
 *     handler naming it is refused rather than reading or writing someone else's data.
 */

import { isConversionCollection } from './collectionName';

/** Who is using a collection: the public form endpoint, or one of the project's own handlers. */
export type CollectionOrigin = 'public' | 'handler';

/** The refusal a public post to a conversion-owned collection gets: indistinguishable from a missing one. */
export const UNKNOWN_COLLECTION = 'Unknown collection.';

/** Why `origin` may not use the collection `name` whose row says `createdByConversion`, or null when it may. */
export function collectionUseRefusal(name: string, createdByConversion: boolean | null | undefined, origin: CollectionOrigin): string | null {
  const owned = createdByConversion === true;
  if (owned && origin === 'public') return UNKNOWN_COLLECTION;
  if (!owned && origin === 'handler' && isConversionCollection(name)) {
    return `"${name}" was not created by server conversion, so a handler cannot use it.`;
  }
  return null;
}
