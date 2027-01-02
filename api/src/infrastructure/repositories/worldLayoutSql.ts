/** A workspace's stored World layout, as `WorldLayoutRepository.ts` writes it and every check of a place on the ground reads it. */
import { fixedSites, readWorldLayout, sitesAsLaid, type FixedSite } from '@builderforce/creation-canvas-contract';
import { eq } from 'drizzle-orm';
import type { WorldGround } from '../../application/creation/worldSessions';
import type { Db, Tx } from '../database/connection';
import { settings } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';

export const LAYOUT_FEATURE = 'world_layout';
export const LAYOUT_SCOPE = 'tenant';
/** The segment the ground is of; empty for a workspace without segments. */
export const layoutScopeRef = ({ segmentId }: WorldGround): string => segmentId ?? '';

/** The layout as it is stored; undefined where nobody changed anything yet. */
export async function storedWorldLayout(db: Db | Tx, ground: WorldGround): Promise<unknown> {
  const [row] = await (db as Db).select({ value: settings.value }).from(settings)
    .where(scopedToTenant(settings, ground.tenantId, eq(settings.scope, LAYOUT_SCOPE), eq(settings.scopeRef, layoutScopeRef(ground)), eq(settings.feature, LAYOUT_FEATURE)))
    .limit(1);
  return row?.value;
}

/** What always stands on the ground with this stored layout. */
export const sitesOfLayout = (stored: unknown): readonly FixedSite[] => sitesAsLaid(fixedSites(), readWorldLayout(stored));
