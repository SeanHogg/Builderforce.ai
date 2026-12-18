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

/** The payload as a plain object (a non-object payload reads as `{}`), with every email-named key removed when `stripEmail`. */
export function handlerRecordPayload(payload: unknown, stripEmail: boolean): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  return (stripEmail ? omitKeysDeep(payload, isEmailKey) : { ...(payload as Record<string, unknown>) }) as Record<string, unknown>;
}
