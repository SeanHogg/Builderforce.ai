/**
 * An authenticated LLM route handler: resolve the caller's tenant access, answer the refusal, or
 * run the handler with it. The ONE spelling of the `const access = await accessOrRefusal(c); if
 * (access instanceof Response) return access;` opening. A route that must do something before it
 * authenticates (the guest token on chat completions) calls `accessOrRefusal` itself.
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
