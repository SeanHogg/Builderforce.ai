/**
 * The server's Developer-role refusal, in the reader's language.
 *
 * `requireRole` and the project write gate answer 403 with `code: 'role_required'` and the role
 * the action needs (`@builderforce/tenant-role` `roleRefusalFields`). The transport
 * (`apiClient`) is the ONE place a non-ok answer becomes a toast and a thrown error, so it asks
 * this module once and both read the same localized `common.requiresDeveloperRole` — never the
 * server's English sentence. Any other 403 (a foreign project, a governance refusal) and every
 * other status keep the server's own words.
 *
 * The transport runs outside React, so the sentence is read from the active locale's catalog
 * (`readLocaleCookie`, the same reader the transport's locale header uses) through the ONE
 * catalog loader, which caches it — the page has already loaded it.
 */
import { isDeveloperRoleRefusal } from '@builderforce/tenant-role';

/** The localized role sentence for a Developer-role refusal; null for any other answer. */
export async function roleRefusalText(status: number, code: unknown, details: unknown): Promise<string | null> {
  if (!isDeveloperRoleRefusal(status, code, details)) return null;
  // Loaded on demand: the catalog module imports the reporter, which imports this transport.
  const [{ loadCatalog }, { DEFAULT_LOCALE, readLocaleCookie }] = await Promise.all([import('@/i18n/catalog'), import('@/i18n/config')]);
  const messages = await loadCatalog(readLocaleCookie() ?? DEFAULT_LOCALE);
  const text = (messages.common as Record<string, unknown> | undefined)?.requiresDeveloperRole;
  return typeof text === 'string' && text ? text : null;
}
