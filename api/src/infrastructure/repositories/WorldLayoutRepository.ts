/**
 * The World's layout of a workspace segment, one row of the kernel's `settings`: there is one per ground, it is read whole and nobody
 * filters on it. Queries only: what it means is `application/creation/worldLayout.ts`. It is changed under the ground's own lock, the
 * one a session is placed under, so neither is ever put on ground the other has just taken.
 */
import type { SessionAreaRect } from '@builderforce/creation-canvas-contract';
import { sql } from 'drizzle-orm';
import type { LayoutStep, WorldLayoutStore } from '../../application/creation/worldLayout';
import type { WorldGround } from '../../application/creation/worldSessions';
import { inTransaction, type Db } from '../database/connection';
import { settings } from '../database/schema';
import { lockGround, placedSessions, standingOn } from './sessionGroundSql';
import { LAYOUT_FEATURE, LAYOUT_SCOPE, layoutScopeRef, sitesOfLayout, storedWorldLayout } from './worldLayoutSql';

export function createWorldLayoutStore(db: Db): WorldLayoutStore {
  return {
    read: (ground) => storedWorldLayout(db, ground),

    change<Answer>(ground: WorldGround, userId: string, step: (stored: unknown, sessions: readonly SessionAreaRect[]) => LayoutStep<Answer>) {
      return inTransaction<Answer>(db, async (tx) => {
        await lockGround(tx, ground);
        const stored = await storedWorldLayout(tx, ground);
        const sessions = standingOn(sitesOfLayout(stored), await placedSessions(tx, ground)).map(({ area }) => area);
        const { keep, answer } = step(stored, sessions);
        if (keep) {
          await tx.insert(settings).values({
            tenantId: ground.tenantId, scope: LAYOUT_SCOPE, scopeRef: layoutScopeRef(ground), feature: LAYOUT_FEATURE, value: keep, updatedBy: userId,
          }).onConflictDoUpdate({
            target: [settings.tenantId, settings.scope, settings.scopeRef, settings.feature],
            set: { value: keep, updatedBy: userId, updatedAt: sql`now()` },
          });
        }
        return answer;
      });
    },
  };
}
