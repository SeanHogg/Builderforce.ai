/**
 * An authenticated gateway route handler: resolve the caller's tenant access, answer the refusal,
 * or run the handler with it. Every route that authenticates FIRST opens through here, so a handler
 * cannot run without its access. The one exception is `POST /v1/chat/completions`, which must send
 * a guest token to the guest handler before the tenant check and so calls `accessOrRefusal` itself.
 * `accessRefusal.routes.test.ts` walks the mounted routes and fails on one that skips the check.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { keyIsUnrestricted } from '../../../application/llm/tenantApiKeyAccessPolicy';
import { assertMinRole, type TenantRole } from '../../../domain/shared/types';
import { accessOrRefusal, respondToAccessError, TenantAccessError, type TenantAccess } from './access';

/** The stable code of a refusal to a key limited by scopes or an origin allowlist. */
export const RESTRICTED_API_KEY = 'restricted_api_key';

export function withAccess<P extends string>(
  handle: (c: Context<HonoEnv, P>, access: TenantAccess) => Promise<Response>,
): (c: Context<HonoEnv, P>) => Promise<Response> {
  return async (c) => {
    const access = await accessOrRefusal(c);
    return access instanceof Response ? access : handle(c, access);
  };
}

/**
 * {@link withAccess} for a route that acts AS the member: managing the workspace, or handing out a
 * personal credential. A key limited by scopes or an origin allowlist carries its creator's role
 * but not their authority, so it is refused whatever that role is.
 */
export function withMember<P extends string>(
  handle: Parameters<typeof withAccess<P>>[0],
): ReturnType<typeof withAccess<P>> {
  return withAccess<P>(async (c, access) => {
    if (!keyIsUnrestricted({ scopes: access.tenantApiKeyScopes, allowedOrigins: access.tenantApiKeyAllowedOrigins })) {
      return respondToAccessError(c as unknown as Context<HonoEnv>, new TenantAccessError(
        403, RESTRICTED_API_KEY, 'This API key is limited by scopes or allowed origins and cannot do this. Use an unrestricted key or sign in.',
      ));
    }
    return handle(c, access);
  });
}

/**
 * {@link withMember} for a route that requires a tenant role: the gateway's `requireRole`, over the
 * role the access was resolved with. A lower role gets the shared `role_required` 403.
 * `providerConnections.roles.routes.test.ts` fails on a gateway write mounted without it.
 */
export function withRole<P extends string>(
  minimum: TenantRole,
  handle: Parameters<typeof withAccess<P>>[0],
): ReturnType<typeof withAccess<P>> {
  return withMember<P>(async (c, access) => {
    assertMinRole(access.role, minimum);
    return handle(c, access);
  });
}
