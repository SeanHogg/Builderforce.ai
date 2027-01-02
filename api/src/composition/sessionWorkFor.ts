/** Merging, deleting, archiving and bringing back a session, on this deployment's storage and rooms. */
import { SessionWork } from '../application/creation/sessionWork';
import { canvasProjectionScope, reconcileCanvasBoards } from '../application/creation/sync/canvasSyncProjection';
import type { Env } from '../env';
import type { Db } from '../infrastructure/database/connection';
import { createSessionNews } from '../infrastructure/relay/sessionNews';
import { createSessionMergeStore } from '../infrastructure/repositories/SessionMergeRepository';
import { createSessionRemovalStore } from '../infrastructure/repositories/SessionRemovalRepository';

export const sessionWorkFor = (db: Db) => (env: Env): SessionWork =>
  new SessionWork(db, env, {
    merges: createSessionMergeStore(db),
    removals: createSessionRemovalStore(db),
    news: createSessionNews(env),
    devices: { boardsChanged: (tenantId, boardIds) => reconcileCanvasBoards(db, canvasProjectionScope(tenantId), boardIds) },
  });
