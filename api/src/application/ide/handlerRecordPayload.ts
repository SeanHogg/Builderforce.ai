/**
 * The stored payload of a site record as a handler reads it (HOST-G015, H1).
 *
 * A collection conversion owns (`site_collections.created_by_conversion`) never hands
 * back an email. Removing the row's `email` column is not enough: `sanitizeSubmission`
 * keeps the submitted fields verbatim, so a payload posted with `email`, `contactEmail`,
 * `user_email` or `e-mail` — at any depth — still carries the address. Every handler
 * read — the hosted route's and the self-hosted engine's
 * `GET /api/backend-runtime/.../collections/<name>`, both through
 * `listSiteRecordsForHandler` — takes its payload from here.
 */

import { omitKeysDeep } from '@builderforce/local-first';

/**
 * A key that names an email: its letters and digits contain `email` (`contactEmail`, `user_email`, `e-mail`, `EMAIL`).
 * Also what server conversion refuses to match a record on (`classify.findInStore`): the key is stripped here.
 */
export const isEmailKey = (key: string): boolean => key.toLowerCase().replace(/[^a-z0-9]/g, '').includes('email');

/** The form sanitizer stores nested fields as JSON text. Keep that wire format on reads. */
function redactStoredField(value: unknown, fieldLimit: number): unknown {
  if (typeof value !== 'string' || !(value.startsWith('{') || value.startsWith('['))) return value;
  try {
    const decoded: unknown = JSON.parse(value);
    return JSON.stringify(omitKeysDeep(decoded, isEmailKey));
  } catch (error) {
    // An object cut off at the storage limit can still contain a complete address.
    // Short text that merely starts with a bracket is an ordinary form value.
    return error instanceof SyntaxError && value.length < fieldLimit ? value : null;
  }
}

/** Remove email fields from both structured payloads and previously serialized form values. */
export function handlerRecordPayload(payload: unknown, stripEmail: boolean, fieldLimit = Infinity): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  if (!stripEmail) return { ...payload };
  const clean = omitKeysDeep(payload, isEmailKey) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(clean).map(([key, value]) => [key, redactStoredField(value, fieldLimit)]));
}
