/**
 * regression: S1 — a tenant model can never be pointed at Evermind weights another tenant owns.
 * The write is refused (403 model_not_owned) before any statement runs, and a legacy row that
 * already names another tenant's prefix is resolved `not-owned` and refused at serve time.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { __clearL1CacheForTests, bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { OwnModelNotOwnedError } from '../modelArtifacts/ownedEvermindRef';
import { artifactsVersionKey } from '../modelArtifacts/artifactReads';
import { createTenantModel, resolveTenantModel, tenantModelResolveKey, updateTenantModel } from './tenantModelService';
import { assertCloudServable } from './tenantModelResolution';

const env = undefined as never;

describe('tenant model writes — Evermind ownership', () => {
  it('regression: tenant A patching baseModel to tenant B\'s prefix is refused, and nothing is written', async () => {
    const db = fakeDb([]);
    await expect(updateTenantModel(env, db as never, 7, 'tm-1', { baseModel: 'evermind/models/8/b' })).rejects.toBeInstanceOf(OwnModelNotOwnedError);
    expect(db.calls).toEqual([]);
  });

  it('regression: creating a model whose trainedModelRef is another tenant\'s is refused', async () => {
    const db = fakeDb([]);
    await expect(createTenantModel(env, db as never, 7, null, { name: 'Steal', trainedModelRef: 'evermind-models/8/u' })).rejects.toBeInstanceOf(OwnModelNotOwnedError);
    expect(db.calls).toEqual([]);
  });

  it('the tenant\'s own Evermind prefix and a non-Evermind base are written', async () => {
    const db = fakeDb([[], []]);
    await updateTenantModel(env, db as never, 7, 'tm-1', { baseModel: 'evermind/models/7/a' });
    await updateTenantModel(env, db as never, 7, 'tm-1', { baseModel: 'gpt-4o' });
    expect(db.calls.map((c) => c.kind)).toEqual(['update', 'update']);
  });
});

describe('legacy serving path — Evermind ownership', () => {
  beforeEach(() => __clearL1CacheForTests());

  it('regression: a legacy row naming another tenant\'s Evermind prefix resolves not-owned, with no base, and is refused', async () => {
    const row = {
      id: 'tm-9', tenantId: 7, name: 'Old', slug: 'old', baseModel: 'evermind/evermind-models/8/u', systemPrompt: null, params: {},
      personaId: null, providerKey: null, trainedModelRef: null, artifactId: null, live: false, projectId: null,
      visibility: 'tenant', createdBy: null, createdAt: new Date(), updatedAt: new Date(),
    };
    const db = fakeDb([[{ row, artifactFormat: null, artifactPrefix: null }]]);
    const tm = await resolveTenantModel(env, db as never, 7, 'tenant_model:old');
    expect(tm).toMatchObject({ baseModel: null, serving: { kind: 'not-owned' } });
    expect(() => assertCloudServable(tm)).toThrow(OwnModelNotOwnedError);
  });

  it('regression: the resolve cache key carries the artifact version, so a discarded artifact re-resolves owns()', async () => {
    expect(tenantModelResolveKey(7, 'bot', 'm1', 'a1')).not.toBe(tenantModelResolveKey(7, 'bot', 'm1', 'a2'));
    const row = {
      id: 'tm-1', tenantId: 7, name: 'Bot', slug: 'bot', baseModel: 'evermind/models/7/a', systemPrompt: null, params: {},
      personaId: null, providerKey: null, trainedModelRef: null, artifactId: null, live: false, projectId: null,
      visibility: 'tenant', createdBy: null, createdAt: new Date(), updatedAt: new Date(),
    };
    const db = fakeDb([[{ row, artifactFormat: null, artifactPrefix: null }], [{ row, artifactFormat: null, artifactPrefix: null }]]);
    await resolveTenantModel(env, db as never, 7, 'tenant_model:bot');
    await resolveTenantModel(env, db as never, 7, 'tenant_model:bot');
    expect(db.calls).toHaveLength(1);
    // Storing or discarding an artifact bumps the artifact version: the next resolve reads again.
    await bumpCacheVersion(env, artifactsVersionKey(7));
    await resolveTenantModel(env, db as never, 7, 'tenant_model:bot');
    expect(db.calls).toHaveLength(2);
  });
});
