/**
 * Sync routes — mounted under /api/sync/v1 (offline-first batch protocol, G15–G18).
 *
 *   POST /push  → one receipt per event (`handleSyncPush`)
 *   POST /pull  → one cursor page (`handleSyncPull`); an optional `boardIds` (at most
 *                 `MAX_PULL_BOARD_IDS`, each a board UUID, else 400 `invalid_board_ids`) asks for
 *                 those boards' Canvas records only, narrowed to the ones the caller may read
 *
 * The tenant, user and role come from the authenticated token ONLY; a body that
 * names another tenant is refused by the use case, and one that names none is
 * bound to the caller's. This file reads the request and writes the response —
 * the protocol lives in `application/sync/`, persistence behind `SyncStores`.
 *
 * Response contract (what `packages/local-first/src/httpSyncTransport.ts` reads):
 *   push 200 `{ receipts: SyncReceipt[] }` · pull 200 `SyncPullResult`
 *   refusal 400/403 `{ error: code }` — nothing was applied.
 */

import { Hono } from 'hono';
import { authMiddleware } from '../middleware/authMiddleware';
import type { Env, HonoEnv } from '../../env';
import { requestDb, type DbHandle } from '../../application/shared/dbHandle';
import { recordEditorPresenceFromRequest } from '../../application/vscode/editorPresence';
import { handleSyncPull } from '../../application/sync/handleSyncPull';
import { handleSyncPush } from '../../application/sync/handleSyncPush';
import { readSyncBody } from '../../application/sync/syncEnvelope';
import type { SyncAuthContext, SyncStores } from '../../application/sync/syncPorts';

export const SYNC_ROUTE_BASE = '/api/sync/v1';
export const SYNC_PUSH_PATH = `${SYNC_ROUTE_BASE}/push`;
export const SYNC_PULL_PATH = `${SYNC_ROUTE_BASE}/pull`;

/** Builds the persistence port for a request's database handle (composition root supplies it).
 *  nv reaches the usage ledger, which lives in its own database (PRD 36.4). */
export type SyncStoresFor = (db: DbHandle, env: Env) => SyncStores;

export function createSyncRoutes(storesFor: SyncStoresFor): Hono<HonoEnv> {
  const r = new Hono<HonoEnv>();
  r.use('*', authMiddleware);

  const auth = (c: { get: (key: string) => unknown }): SyncAuthContext => ({
    tenantId: c.get('tenantId') as number,
    userId: c.get('userId') as string,
    role: String(c.get('role') ?? ''),
    segmentId: (c.get('segmentId') as string | null | undefined) ?? null,
  });

  r.post('/push', async (c) => {
    const body = readSyncBody(await c.req.text());
    const response = await handleSyncPush(body, { auth: auth(c), now: new Date(), stores: storesFor(requestDb(c), c.env) });
    if (!response.ok) return c.json({ error: response.code }, response.status);
    return c.json({ receipts: response.receipts }, 200);
  });

  r.post('/pull', async (c) => {
    const body = readSyncBody(await c.req.text());
    // The editor's presence rides on this pull (one background call, not two): see editorPresence.ts.
    const caller = auth(c);
    await recordEditorPresenceFromRequest(requestDb(c), c.env, c.req.raw.headers, { tenantId: caller.tenantId, userId: caller.userId });
    const response = await handleSyncPull(body, { auth: auth(c), now: new Date(), stores: storesFor(requestDb(c), c.env) });
    if (!response.ok) return c.json({ error: response.code }, response.status);
    return c.json(response.result, 200);
  });

  return r;
}
