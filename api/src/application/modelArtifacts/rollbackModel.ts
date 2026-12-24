/**
 * rollbackModel — re-point one stable, callable Studio model at a prior immutable Evermind
 * package (`POST /api/studio/models/:slug/rollback`). The previous package is kept and its ref is
 * returned as the rollback token, so a rollback is itself reversible.
 *
 * The target is another of the tenant's models (`targetSlug`) or an explicit ref; either way it
 * must be the tenant's own weights (`OwnModelRefScope.owns`) and its package must exist. A target
 * with a `model_artifacts` row is re-pointed through the ONE register path (`registerArtifact`); a
 * legacy ref the 1422 backfill never adopted falls back to the old columns, with the artifact
 * cleared so they win.
 */
import { EVERMIND_VENDOR_PREFIX } from '@builderforce/model-artifact';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { TenantModelView } from '../llm/tenantModelService';
import type { ArtifactRepository } from './artifactRepository';
import { modelArtifactServices } from './modelArtifactServices';
import { evermindRefOf } from './ownedEvermindRef';
import { publishedEvermindDeps, type PublishedEvermindDeps } from './publishedEvermind';
import { registerArtifact, type RegisterArtifactDeps } from './registerArtifact';

export interface RollbackModelDeps extends PublishedEvermindDeps {
  /** null when artifact storage is not configured: every target then reads as missing. */
  storage: {
    /** Whether the Evermind package under `ref` exists. */
    hasPackage(ref: string): Promise<boolean>;
    artifacts: Pick<ArtifactRepository, 'findByPrefix'>;
    register: RegisterArtifactDeps;
  } | null;
}

export interface RollbackModelInput {
  tenantId: number;
  slug: string;
  targetSlug?: string | null;
  targetEvermindRef?: string | null;
}

export type RollbackModelResult =
  | { ok: true; model: TenantModelView; previousBaseModel: string; activeBaseModel: string; rollbackToken: string }
  | { ok: false; code: 'model_not_found' | 'target_required' | 'target_not_found' | 'rollback_failed' };

export async function rollbackModel(deps: RollbackModelDeps, input: RollbackModelInput): Promise<RollbackModelResult> {
  const current = await deps.resolve(input.slug);
  const currentRef = evermindRefOf(current?.baseModel);
  if (!current || currentRef === null) return { ok: false, code: 'model_not_found' };

  const targetSlug = input.targetSlug?.trim() ?? '';
  const target = targetSlug ? await deps.resolve(targetSlug) : null;
  const nextRef = evermindRefOf(target?.baseModel) ?? input.targetEvermindRef?.trim() ?? '';
  if (!nextRef || !(await deps.scope.owns(nextRef))) return { ok: false, code: 'target_required' };

  const storage = deps.storage;
  if (!storage || !(await storage.hasPackage(nextRef))) return { ok: false, code: 'target_not_found' };

  const activeBaseModel = `${EVERMIND_VENDOR_PREFIX}${nextRef}`;
  const targetArtifact = await storage.artifacts.findByPrefix(input.tenantId, nextRef);
  let updated: TenantModelView | null;
  if (targetArtifact) {
    const registered = await registerArtifact(storage.register, { tenantId: input.tenantId, artifactId: targetArtifact.id, slug: current.slug });
    updated = registered.ok ? registered.model : null;
  } else {
    updated = await storage.register.models.update(input.tenantId, current.id, { baseModel: activeBaseModel, trainedModelRef: nextRef, artifactId: null });
  }
  if (!updated) return { ok: false, code: 'rollback_failed' };
  return { ok: true, model: updated, previousBaseModel: current.baseModel as string, activeBaseModel, rollbackToken: currentRef };
}

/** The ports for one request's tenant: the published-model resolution plus R2 and the register path. */
export function rollbackModelDeps(env: Env, db: Db, tenantId: number): RollbackModelDeps {
  const services = modelArtifactServices(env, db);
  const uploads = env.UPLOADS;
  return {
    ...publishedEvermindDeps(env, db, tenantId),
    storage: services && uploads
      ? {
          hasPackage: async (ref) => !!(await uploads.head(`${ref}/model.evermind`)),
          artifacts: services.store.repo,
          register: services.register,
        }
      : null,
  };
}
