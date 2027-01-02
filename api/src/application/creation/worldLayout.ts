/**
 * THE WORLD AS A WORKSPACE LAID IT OUT: where the towns, the HQ, the buildings and the scenery stand now, for everybody in it. A
 * change comes as a patch and is put on what is stored at that moment, so two people who move different things both keep what they
 * did. What a layout is and where a thing may be put are the contract's (`worldLayout.ts`, `worldLayoutRule.ts`).
 */
import {
  ISLAND, changedSince, fixedSites, isDryArea, isEmptyPatch, layoutRefusal, patchedLayout, readWorldLayout,
  type LayoutRefusal, type SessionAreaRect, type WorldLayout, type WorldLayoutPatch,
} from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import { bumpCacheVersionSafe, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { versionToken } from '../../infrastructure/cache/versionToken';
import type { Db } from '../../infrastructure/database/connection';
import { createWorldLayoutStore } from '../../infrastructure/repositories/WorldLayoutRepository';
import type { WorldGround } from './worldSessions';
import { worldSessionsChanged } from './worldSessionsVersion';

/** What a change makes of the stored layout: what to keep (null: leave it as it is), and the answer for whoever asked. */
export interface LayoutStep<Answer> { keep: WorldLayout | null; answer: Answer }

/** Storage of a ground's layout. The Drizzle implementation is `infrastructure/repositories/WorldLayoutRepository.ts`. */
export interface WorldLayoutStore {
  /** As it is stored; undefined where nobody changed anything yet. */
  read(ground: WorldGround): Promise<unknown>;
  /** One change of the ground at a time: `step` gets what is stored and the sessions' areas as they are at that moment. */
  change<Answer>(
    ground: WorldGround, userId: string, step: (stored: unknown, sessions: readonly SessionAreaRect[]) => LayoutStep<Answer>,
  ): Promise<Answer>;
}

export type LayoutChange = { kind: 'kept'; layout: WorldLayout } | { kind: 'refused'; refusal: LayoutRefusal };

/** Every write bumps the version, so nobody waits for this. */
const CACHE_TTL = { kvTtlSeconds: 300, l1TtlMs: 5_000 } as const;
const versionKey = (tenantId: number): string => `world-layout-version:tenant:${tenantId}`;

export class WorldLayouts {
  constructor(private readonly store: WorldLayoutStore, private readonly env: Env) {}

  async read(ground: WorldGround): Promise<WorldLayout> {
    const version = await versionToken(this.env, versionKey(ground.tenantId));
    return getOrSetCached(this.env, `world-layout:t:${ground.tenantId}:s:${ground.segmentId ?? 'none'}:v:${version}`,
      async () => readWorldLayout(await this.store.read(ground)), CACHE_TTL);
  }

  /** `expected`: how the things of the patch stood for the person. Where one does not any more, the newer change stays. */
  async change(ground: WorldGround, userId: string, patch: WorldLayoutPatch, expected: WorldLayoutPatch | null = null): Promise<LayoutChange> {
    if (isEmptyPatch(patch)) return { kind: 'kept', layout: await this.read(ground) };
    const answer = await this.store.change<LayoutChange>(ground, userId, (stored, sessions) => {
      const before = readWorldLayout(stored), changed = expected && changedSince(before, expected);
      const refusal = changed ? { reason: 'changed' as const, id: changed } : layoutRefusal(before, patch, { sites: fixedSites(), isDry: (rect) => isDryArea(ISLAND.facts, rect), sessions });
      if (refusal) return { keep: null, answer: { kind: 'refused', refusal } };
      const layout = patchedLayout(before, patch);
      return { keep: layout, answer: { kind: 'kept', layout } };
    });
    if (answer.kind === 'kept') {
      await Promise.all([
        bumpCacheVersionSafe(this.env, versionKey(ground.tenantId), 'worldLayoutChanged', { tenantId: ground.tenantId }),
        // Where a session is shown depends on where the towns are, and the lists tell of the ground hidden ones are shown on.
        patch.things ? worldSessionsChanged(this.env, ground.tenantId) : undefined,
      ]);
    }
    return answer;
  }
}

export const worldLayoutsFor = (db: Db, env: Env): WorldLayouts => new WorldLayouts(createWorldLayoutStore(db), env);
