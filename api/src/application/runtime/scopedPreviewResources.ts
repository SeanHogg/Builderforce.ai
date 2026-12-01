import type { ResourceBudget } from '@builderforce/app-detect/manifest';
import type { Env } from '../../env';
import { reservePreviewResources, releasePreviewResources, previewTenantLimit, type PreviewLeaseKey } from '../../infrastructure/repositories/previewResourceLeases';
import { projectInCallerScope } from '../security/runtimeShieldIncidents';
import type { DbHandle } from '../shared/dbHandle';

type RequestKey = Omit<PreviewLeaseKey, 'tenantId'>;
type Scope = { tenantId: number; segmentId: string };

export function scopedPreviewResources(db: DbHandle, env: Env, caller: Scope) {
  return {
    async reserve(key: RequestKey, budget: ResourceBudget, previous?: string) {
      if (!await projectInCallerScope(env, db, caller, key.projectId)) return null;
      const result = await reservePreviewResources(db, { ...key, tenantId: caller.tenantId }, budget, previous);
      const tenantLimit = result.outcome === 'quota' ? await previewTenantLimit(db, caller.tenantId) : undefined;
      return { ...result, tenantLimit };
    },
    async release(key: RequestKey) {
      if (!await projectInCallerScope(env, db, caller, key.projectId)) return false;
      await releasePreviewResources(db, { ...key, tenantId: caller.tenantId });
      return true;
    },
  };
}
