/**
 * A site collection's name — the ONE rule, shared by the datastore (`siteData.ts`)
 * and the handler vocabulary (`backend/dataWriteStep.ts`).
 *
 * Pure and dependency-free on purpose: the handler spec parser runs wherever a
 * spec is validated (the authoring API, a conversion proposal check), and it must
 * not pull the database layer in just to know what a collection may be called.
 */

/** Collection names are URL segments: lowercase alnum + hyphen, 1–64 chars. */
const COLLECTION_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/**
 * Normalize a collection name to its URL form, or null when unusable. Shared by
 * the create path and the public write path so a collection can never be
 * created under a name the router cannot address.
 */
export function normalizeCollectionName(raw: string): string | null {
  const slug = String(raw ?? '')
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  if (!slug || !COLLECTION_RE.test(slug)) return null;
  return slug;
}

/**
 * The namespace of collections server conversion owns (HOST-G015). A converted
 * in-memory store `todos` lives in `srv-todos`, never in a same-named collection the
 * site already had: binding `const signups = []` to the site's real `signups` list
 * would publish every signup's data through a public `GET`.
 */
export const CONVERSION_COLLECTION_PREFIX = 'srv-';

/** The collection a converted in-memory store is kept in; null when the name cannot be one. */
export function conversionCollectionName(store: string): string | null {
  const base = normalizeCollectionName(store);
  return base ? normalizeCollectionName(`${CONVERSION_COLLECTION_PREFIX}${base}`) : null;
}

/** True for a collection in the conversion namespace — read back as payload only, oldest first. */
export function isConversionCollection(name: string): boolean {
  return name.startsWith(CONVERSION_COLLECTION_PREFIX);
}
