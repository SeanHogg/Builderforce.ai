/**
 * The superadmin DIRECTORIES — thin HTTP over `application/admin/admin*Directory.ts`:
 *
 *   GET /api/admin/tenants?q=&limit=&offset=   workspaces + plan/paid/trial/legacy + wallet balances
 *   GET /api/admin/users?q=&limit=&offset=     accounts + workspace count + best workspace plan
 *
 * Mounted inside `createAdminRoutes()`, whose `superAdminMiddleware` gates every
 * route here. Each response keeps its historical list key (`tenants` / `users`) and
 * adds `total` (rows matching the search) for the pager; the default page is the
 * historical 500-row cap.
 */
import { Hono, type Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { requestDb } from '../../../application/shared/dbHandle';
import { adminDirectoryPageFrom } from '../../../application/admin/adminDirectoryPage';
import { listAdminTenants } from '../../../application/admin/adminTenantDirectory';
import { listAdminUsers } from '../../../application/admin/adminUserDirectory';

const pageOf = (c: Context<HonoEnv>) => adminDirectoryPageFrom({
  q: c.req.query('q'),
  limit: c.req.query('limit'),
  offset: c.req.query('offset'),
});

export function createAdminDirectoryRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/tenants', async (c) => {
    const { rows, total } = await listAdminTenants(requestDb(c), pageOf(c));
    return c.json({ tenants: rows, total });
  });

  router.get('/users', async (c) => {
    const { rows, total } = await listAdminUsers(requestDb(c), pageOf(c));
    return c.json({ users: rows, total });
  });

  return router;
}
