import { Hono, type Context } from 'hono';
import { WORKSPACE_TOKEN_ROUTE } from '@builderforce/device-auth';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { TenantService } from '../../application/tenant/TenantService';
import { issueWorkspaceToken } from '../../application/auth/issueWorkspaceToken';
import { authMiddleware } from '../middleware/authMiddleware';
import { claimsFromContext } from '../middleware/requestClaims';
import { parseBody, z } from './requestBody';

const WorkspaceTokenBody = z.object({ tenantId: z.number().int().positive() });

export function workspaceTokenHandler(db: Db, tenantService: TenantService) {
  return async (c: Context<HonoEnv>, tenantId: number) => {
    const { status, body } = await issueWorkspaceToken(db, tenantService, c.env.JWT_SECRET, {
      userId: c.get('userId') as string,
      tenantId,
      fromTenantId: c.get('tenantId'),
      ...claimsFromContext(c),
    });
    return c.json(body, status);
  };
}

export function createWorkspaceTokenRoutes(db: Db, tenantService: TenantService): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  const mint = workspaceTokenHandler(db, tenantService);
  router.post(WORKSPACE_TOKEN_ROUTE, authMiddleware, async (c) => {
    const { tenantId } = await parseBody(c, WorkspaceTokenBody);
    return mint(c, tenantId);
  });
  return router;
}
