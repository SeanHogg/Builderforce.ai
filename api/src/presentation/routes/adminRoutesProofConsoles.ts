/**
 * Superadmin proof consoles — the Wizard-of-Oz operator queue and the pilot report.
 *
 *   GET /proof-consoles/queue   requests waiting, with the SLA clock
 *   GET /proof-consoles/pilot   the cohort's feedback and its deciding number
 *
 * These replace the public `/queue` and `/pilot-report` handlers (UX-G008), whose
 * replies carried requester and cohort contacts. They sit under `adminRoutes`, so the
 * ONE superadmin gate (`superAdminMiddleware`) covers them; nothing here re-checks it.
 * Each read is audited, because it hands a platform operator other tenants' contacts.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { loadPilotConsole, loadQueueConsole } from '../../application/admin/adminProofConsoles';
import { auditAdmin } from './adminRouteAudit';

export function createAdminProofConsoleRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  router.get('/proof-consoles/queue', async (c) => {
    const view = await loadQueueConsole(requestDb(c));
    await auditAdmin(c, 'PROOF_CONSOLE_VIEWED', { metadata: { console: 'queue', rows: view.rows.length } });
    return c.json(view);
  });

  router.get('/proof-consoles/pilot', async (c) => {
    const view = await loadPilotConsole(requestDb(c));
    await auditAdmin(c, 'PROOF_CONSOLE_VIEWED', { metadata: { console: 'pilot', rows: view.rows.length } });
    return c.json(view);
  });

  return router;
}
