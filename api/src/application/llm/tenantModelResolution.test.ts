import { beforeEach, describe, expect, it } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { assertCloudServable, LocalOnlyModelError, resolveServing } from './tenantModelResolution';
import { resolveTenantModel } from './tenantModelService';

const row = (over: Partial<Record<string, unknown>> = {}) => ({
  id: 'tm-1',
  tenantId: 7,
  name: 'Bot',
  slug: 'bot',
  baseModel: null,
  systemPrompt: null,
  params: {},
  personaId: null,
  providerKey: null,
  trainedModelRef: null,
  artifactId: null,
  live: false,
  projectId: null,
  visibility: 'tenant',
  createdBy: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

describe('resolveServing', () => {
  const ownsAll = async () => true;

  it('an Evermind artifact serves in the cloud on evermind/<r2Prefix>', async () => {
    expect(await resolveServing({ baseModel: null, trainedModelRef: null, artifactId: 'a1' }, { format: 'evermind', r2Prefix: 'models/7/a1' }, ownsAll))
      .toEqual({ baseModel: 'evermind/models/7/a1', serving: { kind: 'cloud' } });
  });

  it('any other format is local-only with no cloud base', async () => {
    expect(await resolveServing({ baseModel: 'gpt-x', trainedModelRef: null, artifactId: 'a2' }, { format: 'gguf', r2Prefix: 'models/7/a2' }, ownsAll))
      .toEqual({ baseModel: null, serving: { kind: 'local-only', artifactId: 'a2', format: 'gguf' } });
  });

  it('no artifact keeps the legacy base, then the trained ref', async () => {
    expect((await resolveServing({ baseModel: ' gpt-x ', trainedModelRef: 'evermind-models/7/u', artifactId: null }, null, ownsAll)).baseModel).toBe('gpt-x');
    expect((await resolveServing({ baseModel: null, trainedModelRef: 'evermind-models/7/u', artifactId: null }, null, ownsAll)).baseModel).toBe('evermind/evermind-models/7/u');
    expect((await resolveServing({ baseModel: null, trainedModelRef: null, artifactId: null }, null, ownsAll)).baseModel).toBeNull();
  });

  it('regression: a legacy Evermind ref the tenant does not own is not-owned, with no base', async () => {
    const owns = async (ref: string) => ref.startsWith('evermind-models/7/');
    expect(await resolveServing({ baseModel: null, trainedModelRef: 'evermind-models/8/u', artifactId: null }, null, owns))
      .toEqual({ baseModel: null, serving: { kind: 'not-owned' } });
    expect(await resolveServing({ baseModel: 'evermind/evermind-models/7/u', trainedModelRef: null, artifactId: null }, null, owns))
      .toEqual({ baseModel: 'evermind/evermind-models/7/u', serving: { kind: 'cloud' } });
  });
});

describe('assertCloudServable', () => {
  it('throws a typed 422 for a local-only model and passes everything else', () => {
    expect(() => assertCloudServable({ slug: 'x', serving: { kind: 'local-only', artifactId: 'a', format: 'gguf' } })).toThrow(LocalOnlyModelError);
    try {
      assertCloudServable({ slug: 'x', serving: { kind: 'local-only', artifactId: 'a', format: 'onnx' } });
    } catch (err) {
      expect((err as LocalOnlyModelError).status).toBe(422);
      expect((err as LocalOnlyModelError).fields).toMatchObject({ code: 'model_runs_on_device', format: 'onnx', artifactId: 'a' });
    }
    expect(() => assertCloudServable({ slug: 'x', serving: { kind: 'cloud' } })).not.toThrow();
    expect(() => assertCloudServable({ slug: 'x' })).not.toThrow(); // an entry cached before `serving` existed
    expect(() => assertCloudServable(null)).not.toThrow();
  });
});

describe('resolveTenantModel', () => {
  beforeEach(() => __clearL1CacheForTests());
  const env = undefined as never;

  it('regression: an Evermind artifact row resolves to the in-Worker evermind/<prefix> vendor', async () => {
    const db = fakeDb([[{ row: row({ slug: 'ev', artifactId: 'a1' }), artifactFormat: 'evermind', artifactPrefix: 'models/7/a1' }]]);
    const tm = await resolveTenantModel(env, db as never, 7, 'tenant_model:ev');
    expect(tm).toMatchObject({ baseModel: 'evermind/models/7/a1', artifactId: 'a1', serving: { kind: 'cloud' } });
  });

  it('regression: a GGUF artifact row resolves local-only, never to a silent base', async () => {
    const db = fakeDb([[{ row: row({ slug: 'gg', baseModel: 'gpt-x', artifactId: 'a2' }), artifactFormat: 'gguf', artifactPrefix: 'models/7/a2' }]]);
    const tm = await resolveTenantModel(env, db as never, 7, 'tenant_model:gg');
    expect(tm).toMatchObject({ baseModel: null, serving: { kind: 'local-only', artifactId: 'a2', format: 'gguf' } });
    expect(() => assertCloudServable(tm)).toThrow(LocalOnlyModelError);
  });

  it('regression: a legacy row with only trained_model_ref still resolves to evermind/<ref>', async () => {
    const db = fakeDb([[{ row: row({ slug: 'legacy', trainedModelRef: 'evermind-models/7/u1' }), artifactFormat: null, artifactPrefix: null }]]);
    const tm = await resolveTenantModel(env, db as never, 7, 'tenant_model:legacy');
    expect(tm).toMatchObject({ baseModel: 'evermind/evermind-models/7/u1', artifactId: null, serving: { kind: 'cloud' } });
  });

  it('an unknown slug is null', async () => {
    const db = fakeDb([[]]);
    expect(await resolveTenantModel(env, db as never, 7, 'tenant_model:missing')).toBeNull();
  });
});
