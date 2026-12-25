/**
 * An authenticated gateway route handler: resolve the caller's tenant access, answer the refusal,
 * or run the handler with it. Every route that authenticates FIRST opens through here, so a handler
 * cannot run without its access. The one exception is `POST /v1/chat/completions`, which must send
 * a guest token to the guest handler before the tenant check and so calls `accessOrRefusal` itself.
 * `accessRefusal.routes.test.ts` walks the mounted routes and fails on one that skips the check.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { accessOrRefusal, type TenantAccess } from './access';

export function withAccess<P extends string>(
  handle: (c: Context<HonoEnv, P>, access: TenantAccess) => Promise<Response>,
): (c: Context<HonoEnv, P>) => Promise<Response> {
  return async (c) => {
    const access = await accessOrRefusal(c);
    return access instanceof Response ? access : handle(c, access);
  };
}
