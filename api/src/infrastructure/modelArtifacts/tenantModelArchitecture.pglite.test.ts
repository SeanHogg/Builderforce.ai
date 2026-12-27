/**
 * What `tenant_model:<slug>` answers for a model whose GGUF family the local engine cannot load, over
 * the real tables: the family is read by the ONE statement that already resolved the model (an
 * adapter's from its base), and the cloud refuses it with the reason the device's picker shows.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { __clearL1CacheForTests } from '../cache/readThroughCache';
import { LocalOnlyModelError, assertCloudServable } from '../../application/llm/tenantModelResolution';
import { resolveTenantModel } from '../../application/llm/tenantModelService';
import { ownModelDatabase, type RecordedQuery } from './ownModelDatabase.testUtil';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

let pg: PGlite;
let db: Db;
let queries: RecordedQuery[];
beforeAll(async () => {
  ({ pg, db, queries } = await ownModelDatabase());
  const artifact = (n: number, tenant: number, format: string, architecture: string | null, base: number | null = null) =>
    pg.query(
      `INSERT INTO model_artifacts (id, tenant_id, format, r2_prefix, manifest, architecture, adapter_of) VALUES ($1, $2, $3, $4, '{"files":[]}', $5, $6)`,
      [id(n), tenant, format, `models/${tenant}/${n}`, architecture, base === null ? null : id(base)],
    );
  await artifact(1, 7, 'gguf', 'gemma2');
  await artifact(2, 7, 'gguf', 'qwen3');
  await artifact(3, 7, 'gguf', null);
  await artifact(4, 7, 'lora-adapter', null, 1);
  await artifact(5, 7, 'lora-adapter', null, 2);
  await artifact(6, 8, 'gguf', 'gemma2');
  await artifact(7, 7, 'lora-adapter', null, 6);
  await artifact(8, 7, 'onnx', 'gemma2');
  await artifact(9, 7, 'gguf', 'llama');
  await artifact(10, 7, 'lora-adapter', null, 9);
  for (let n = 1; n <= 10; n += 1) {
    await pg.query(`INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES (7, $1, $1, '{}', $2)`, [`m${n}`, id(n)]);
  }
});
afterAll(() => pg.close());
beforeEach(() => __clearL1CacheForTests());

async function refusalOf(slug: string): Promise<unknown> {
  const model = await resolveTenantModel({} as never, db, 7, `tenant_model:${slug}`);
  try {
    assertCloudServable(model);
  } catch (error) {
    return error;
  }
  throw new Error(`${slug} was served`);
}

describe('resolveTenantModel: the GGUF family', () => {
  it('regression: a gemma2 gguf and an adapter over it are refused with the typed reason, in one statement', async () => {
    for (const [slug, format, artifact] of [['m1', 'gguf', 1], ['m4', 'lora-adapter', 4]] as const) {
      queries.length = 0;
      expect(await refusalOf(slug)).toMatchObject({
        name: 'ModelArchitectureUnsupportedError',
        status: 422,
        fields: { code: 'architecture_unsupported', format, architecture: 'gemma2', artifactId: id(artifact) },
      });
      expect(queries).toHaveLength(1);
    }
  });

  it('regression: llama and its adapter stay local', async () => {
    for (const slug of ['m9', 'm10']) expect(await refusalOf(slug)).toBeInstanceOf(LocalOnlyModelError);
  });

  it('regression: qwen3, an unrecorded family, an adapter over qwen3 and an onnx model keep the "runs on device" answer', async () => {
    for (const slug of ['m2', 'm3', 'm5', 'm8']) expect(await refusalOf(slug)).toBeInstanceOf(LocalOnlyModelError);
  });

  it("regression: another tenant's base is never read for the family", async () => {
    expect(await refusalOf('m7')).toBeInstanceOf(LocalOnlyModelError);
  });
});
