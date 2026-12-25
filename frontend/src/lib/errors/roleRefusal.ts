/**
 * The server's tenant-role refusal, in the reader's language.
 *
 * `requireRole`, the project write gate and the manager/owner gates answer 403 with
 * `code: 'role_required'` and the role the action needs (`@builderforce/tenant-role`
 * `roleRefusalFields`). The transport (`apiClient`) is the ONE place a non-ok answer becomes a
 * toast and a thrown error, so it asks this module once and both read the same localized
 * `common.requires<Role>Role` sentence — never the server's English one. Any other 403 (a foreign
 * project, a governance refusal), a refusal naming a role with no sentence, and every other status
 * keep the server's own words.
 *
 * The transport runs outside React, so the sentence is read from the active locale's catalog
 * (`readLocaleCookie`, the same reader the transport's locale header uses) through the ONE
 * catalog loader, which caches it — the page has already loaded it.
 */
import { TenantRole, refusedRole } from '@builderforce/tenant-role';
import { DEFAULT_LOCALE, readLocaleCookie } from '@/i18n/config';

/** The `common.*` key each refusable role is told through (data, not a branch per role). */
const ROLE_REFUSAL_KEYS: Partial<Record<TenantRole, string>> = {
  [TenantRole.DEVELOPER]: 'requiresDeveloperRole',
  [TenantRole.MANAGER]: 'requiresManagerRole',
  [TenantRole.OWNER]: 'requiresOwnerRole',
};

/** The localized sentence for a role refusal (Developer, Manager or Owner); null for any other answer. */
export async function roleRefusalText(status: number, code: unknown, details: unknown): Promise<string | null> {
  const role = refusedRole(status, code, details);
  const key = role ? ROLE_REFUSAL_KEYS[role] : undefined;
  if (!key) return null;
  // Loaded on demand: the catalog module imports the reporter, which imports this transport.
  const { loadCatalog } = await import('@/i18n/catalog');
  const messages = await loadCatalog(readLocaleCookie() ?? DEFAULT_LOCALE);
  const text = (messages.common as Record<string, unknown> | undefined)?.[key];
  return typeof text === 'string' && text ? text : null;
}
