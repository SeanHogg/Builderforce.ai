/**
 * The World's layout over HTTP. Mounted by `creationSessionRoutes.ts` ahead of its `/:id` routes:
 *
 *   GET   /api/creation-sessions/world-layout    the layout of the caller's ground, and whether they may change it
 *   PATCH /api/creation-sessions/world-layout    WorldLayoutChange  [developer]   409: something stands there, it is water, or
 *                                                                                 what is changed is not as `expected` any more
 *
 * The ground is everybody's in the workspace, so changing it takes a workspace role, not a session's. Every rule is the use case's
 * (`application/creation/worldLayout.ts`).
 */
import type { Context, Hono } from 'hono';
import { readWorldLayoutChange, type WorldLayoutChange, type WorldLayoutResponse } from '@builderforce/creation-canvas-contract';
import type { HonoEnv } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { worldLayoutsFor } from '../../../application/creation/worldLayout';
import { TenantRole, hasMinRole } from '../../../domain/shared/types';
import { requireRole } from '../../middleware/authMiddleware';
import { parseBody, z } from '../requestBody';
import { scope } from '../requestScope';

const EDITS_FROM = TenantRole.DEVELOPER;

const LayoutChangeBody = z.custom<WorldLayoutChange>((value) => readWorldLayoutChange(value) !== null, 'not a change of the world layout');

const groundOf = (c: Context<HonoEnv>) => {
  const { tenantId, segmentId } = scope(c);
  return { tenantId, segmentId: segmentId ?? null };
};

export function mountWorldLayoutRoutes(router: Hono<HonoEnv>, { db }: { db: Db }): void {
  router.get('/world-layout', async (c) => {
    const layout = await worldLayoutsFor(db, c.env).read(groundOf(c));
    return c.json({ layout, canEdit: hasMinRole(c.get('role') as TenantRole, EDITS_FROM) } satisfies WorldLayoutResponse);
  });

  router.patch('/world-layout', requireRole(EDITS_FROM), async (c) => {
    const { patch, expected } = readWorldLayoutChange(await parseBody(c, LayoutChangeBody))!;
    const result = await worldLayoutsFor(db, c.env).change(groundOf(c), c.get('userId') as string, patch, expected);
    if (result.kind === 'refused') {
      return c.json({ error: 'That ground is not free', code: 'world_layout_refused', details: { refusal: result.refusal } }, 409);
    }
    return c.json({ layout: result.layout, canEdit: true } satisfies WorldLayoutResponse);
  });
}
