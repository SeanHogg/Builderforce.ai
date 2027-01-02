/**
 * The World's layout of a workspace segment, one row of the kernel's `settings`: there is one per ground, it is read whole and nobody
 * filters on it. Queries only: what it means is `application/creation/worldLayout.ts`. It is changed under the ground's own lock, the
 * one a session is placed under, so neither is ever put on ground the other has just taken.
 */
import type { SessionAreaRect } from '@builderforce/creation-canvas-contract';
import { eq, sql } from 'drizzle-orm';
import type { LayoutStep, WorldLayoutStore } from '../../application/creation/worldLayout';
import type { WorldGround } from '../../application/creation/worldSessions';
import { inTransaction, type Db, type Tx } from '../database/connection';
import { settings } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { lockGround, placedAreas } from './sessionGroundSql';

const FEATURE = 'world_layout';
const SCOPE = 'tenant';
/** The segment the ground is of; empty for a workspace without segments. */
const scopeRefOf = ({ segmentId }: WorldGround): string => segmentId ?? '';

/** The layout as it is stored; undefined where nobody changed anything yet. Every check of a place on the ground reads it here. */
export async function storedWorldLayout(db: Db | Tx, ground: WorldGround): Promise<unknown> {
  const [row] = await (db as Db).select({ value: settings.value }).from(settings)
    .where(scopedToTenant(settings, ground.tenantId, eq(settings.scope, SCOPE), eq(settings.scopeRef, scopeRefOf(ground)), eq(settings.feature, FEATURE)))
    .limit(1);
  return row?.value;
}

export function createWorldLayoutStore(db: Db): WorldLayoutStore {
  return {
    read: (ground) => storedWorldLayout(db, ground),

    change<Answer>(ground: WorldGround, userId: string, step: (stored: unknown, sessions: readonly SessionAreaRect[]) => LayoutStep<Answer>) {
      return inTransaction<Answer>(db, async (tx) => {
        await lockGround(tx, ground);
        const stored = await storedWorldLayout(tx, ground), sessions = await placedAreas(tx, ground);
        const { keep, answer } = step(stored, sessions);
        if (keep) {
          await tx.insert(settings).values({
            tenantId: ground.tenantId, scope: SCOPE, scopeRef: scopeRefOf(ground), feature: FEATURE, value: keep, updatedBy: userId,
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
