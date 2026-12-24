/**
 * rollbackModel — the decision that moved out of the Studio rollback route (M5): the current
 * model, the owned target, the package check, and register-or-update. The route maps the codes.
 */
import { describe, expect, it, vi } from 'vitest';
import { EVERMIND_VENDOR_PREFIX } from '@builderforce/model-artifact';
import { rollbackModel, type RollbackModelDeps } from './rollbackModel';

const TENANT = 7;
const CURRENT = { id: 'm-cur', slug: 'bot', name: 'Bot', baseModel: `${EVERMIND_VENDOR_PREFIX}models/7/new`, artifactId: 'a-new' };
const PRIOR = { id: 'm-old', slug: 'bot-v1', name: 'Bot v1', baseModel: `${EVERMIND_VENDOR_PREFIX}models/7/old`, artifactId: 'a-old' };

function deps(over: { owned?: (ref: string) => boolean; hasPackage?: boolean; artifact?: { id: string } | null; storage?: false } = {}) {
  const models: Record<string, unknown> = { bot: CURRENT, 'bot-v1': PRIOR };
  const update = vi.fn(async (_t: number, id: string, input: Record<string, unknown>) => ({ id, slug: 'bot', ...input }) as never);
  const findById = vi.fn(async () => ({ id: 'a-old', tenantId: TENANT, format: 'evermind', r2Prefix: 'models/7/old', traceId: 't' }) as never);
  const d: RollbackModelDeps = {
    resolve: async (slug) => (models[slug] ?? null) as never,
    scope: { owns: async (ref) => (over.owned ?? ((r) => r.startsWith('models/7/')))(ref) },
    storage: over.storage === false ? null : {
      hasPackage: async () => over.hasPackage ?? true,
      artifacts: { findByPrefix: async () => (over.artifact === undefined ? { id: 'a-old' } : over.artifact) as never },
      register: {
        artifacts: { findById },
        models: { findBySlug: async () => CURRENT as never, findLiveForProject: async () => null, create: vi.fn(), update },
      },
    },
  };
  return { d, update, findById };
}

describe('rollbackModel', () => {
  it('re-points the model at the target slug\'s registered artifact through registerArtifact', async () => {
    const { d, update, findById } = deps();
    const result = await rollbackModel(d, { tenantId: TENANT, slug: 'bot', targetSlug: 'bot-v1' });
    expect(result).toMatchObject({
      ok: true,
      previousBaseModel: CURRENT.baseModel,
      activeBaseModel: `${EVERMIND_VENDOR_PREFIX}models/7/old`,
      rollbackToken: 'models/7/new',
    });
    expect(findById).toHaveBeenCalledWith(TENANT, 'a-old');
    expect(update.mock.calls[0]![2]).toMatchObject({ artifactId: 'a-old' });
  });

  it('falls back to the legacy columns (artifact cleared) for a ref with no artifact row', async () => {
    const { d, update } = deps({ artifact: null });
    const result = await rollbackModel(d, { tenantId: TENANT, slug: 'bot', targetEvermindRef: ' models/7/legacy ' });
    expect(result.ok).toBe(true);
    expect(update).toHaveBeenCalledWith(TENANT, 'm-cur', {
      baseModel: `${EVERMIND_VENDOR_PREFIX}models/7/legacy`, trainedModelRef: 'models/7/legacy', artifactId: null,
    });
  });

  it('model_not_found when the slug is not a published Evermind model', async () => {
    const { d } = deps();
    expect(await rollbackModel(d, { tenantId: TENANT, slug: 'nope', targetSlug: 'bot-v1' })).toEqual({ ok: false, code: 'model_not_found' });
  });

  it('target_required when there is no target, or it is not the tenant\'s own weights', async () => {
    const { d, update } = deps();
    expect(await rollbackModel(d, { tenantId: TENANT, slug: 'bot' })).toEqual({ ok: false, code: 'target_required' });
    expect(await rollbackModel(d, { tenantId: TENANT, slug: 'bot', targetEvermindRef: 'models/8/theirs' })).toEqual({ ok: false, code: 'target_required' });
    expect(update).not.toHaveBeenCalled();
  });

  it('target_not_found when the package is missing or storage is not configured', async () => {
    expect(await rollbackModel(deps({ hasPackage: false }).d, { tenantId: TENANT, slug: 'bot', targetSlug: 'bot-v1' })).toEqual({ ok: false, code: 'target_not_found' });
    expect(await rollbackModel(deps({ storage: false }).d, { tenantId: TENANT, slug: 'bot', targetSlug: 'bot-v1' })).toEqual({ ok: false, code: 'target_not_found' });
  });

  it('rollback_failed when the write returns no row', async () => {
    const { d, update } = deps({ artifact: null });
    update.mockResolvedValueOnce(null as never);
    expect(await rollbackModel(d, { tenantId: TENANT, slug: 'bot', targetEvermindRef: 'models/7/legacy' })).toEqual({ ok: false, code: 'rollback_failed' });
  });
});
