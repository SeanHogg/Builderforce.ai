/**
 * The tenant model list over the real tables: each model says why no engine can serve it, judged by the
 * shared rule on the family the engine would load (an adapter's BASE's, never what the adapter declares),
 * in one statement however many models there are.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../database/connection';
import { __clearL1CacheForTests } from '../cache/readThroughCache';
import { listTenantModels } from '../../application/llm/tenantModelService';
import { findTenantModelWithArtifact } from './tenantModelArtifactRead';
import { ownModelDatabase, type RecordedQuery } from './ownModelDatabase.testUtil';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** slug, tenant of the artifact, format, declared family, base (null = none recorded), expected reason */
const ROWS: ReadonlyArray<readonly [slug: string, tenant: number, format: string, family: string | null, base: number | null, reason: string | null]> = [
  ['gemma2', 7, 'gguf', 'gemma2', null, 'architecture_unsupported'],
  ['qwen3', 7, 'gguf', 'qwen3', null, null],
  ['unrecorded', 7, 'gguf', null, null, null],
  ['adapter-over-gemma2', 7, 'lora-adapter', 'Qwen3ForCausalLM', 1, 'architecture_unsupported'],
  ['adapter-over-qwen3', 7, 'lora-adapter', 'Qwen3ForCausalLM', 2, null],
  ['adapter-catalog-base', 7, 'lora-adapter', 'Qwen3ForCausalLM', null, null],
  ['adapter-unrecorded-base', 7, 'lora-adapter', 'LlamaForCausalLM', 3, null],
  ['onnx', 7, 'onnx', 'gemma2', null, null],
  ['other-tenant', 8, 'gguf', 'gemma2', null, null],
  ['llama', 7, 'gguf', 'llama', null, null],
  ['adapter-over-llama', 7, 'lora-adapter', 'LlamaForCausalLM', 10, null],
];

let pg: PGlite;
let db: Db;
let queries: RecordedQuery[];
beforeAll(async () => {
  ({ pg, db, queries } = await ownModelDatabase());
  for (const [i, [slug, tenant, format, family, base]] of ROWS.entries()) {
    await pg.query(
      `INSERT INTO model_artifacts (id, tenant_id, format, r2_prefix, manifest, architecture, adapter_of) VALUES ($1, $2, $3, $4, '{"files":[]}', $5, $6)`,
      [id(i + 1), tenant, format, `models/${tenant}/${i + 1}`, family, base === null ? null : id(base)],
    );
    await pg.query(`INSERT INTO tenant_models (tenant_id, name, slug, params, artifact_id) VALUES (7, $1, $1, '{}', $2)`, [slug, id(i + 1)]);
  }
  await pg.query(`INSERT INTO tenant_models (tenant_id, name, slug, params) VALUES (7, 'config-only', 'config-only', '{}')`);
});
afterAll(() => pg.close());
beforeEach(() => __clearL1CacheForTests());

describe('listTenantModels: why a model cannot be served', () => {
  it('regression: one derived reason per model, in one statement, with no artifact internals', async () => {
    queries.length = 0;
    const models = await listTenantModels({} as never, db, 7);
    expect(queries).toHaveLength(1);
    expect(Object.fromEntries(models.map((m) => [m.slug, m.unavailableReason]))).toEqual({
      ...Object.fromEntries(ROWS.map(([slug, , , , , reason]) => [slug, reason])),
      'config-only': null,
    });
    for (const model of models) expect(Object.keys(model)).not.toEqual(expect.arrayContaining(['architecture']));
  });

  it('regression: a list cached by a Worker without the field is never read as one with it', async () => {
    const stored = new Map<string, string>();
    const env = {
      AUTH_CACHE_KV: {
        get: async (key: string, type?: unknown) => {
          const value = stored.get(key) ?? (/^tenant_models:list:7:/.test(key) ? '[{"slug":"stale"}]' : null);
          return value !== null && type ? JSON.parse(value) : value;
        },
        put: async (key: string, value: string) => void stored.set(key, value),
      },
    };
    const models = await listTenantModels(env as never, db, 7);
    expect(models).toHaveLength(ROWS.length + 1);
    expect(models.every((m) => 'unavailableReason' in m)).toBe(true);
  });
});

it("regression: an adapter's family is its base's, never the class name the adapter declares", async () => {
  const family = async (slug: string) => (await findTenantModelWithArtifact(db, 7, slug))?.artifact?.architecture;
  expect(await family('adapter-over-qwen3')).toBe('qwen3');
  expect(await family('adapter-over-llama')).toBe('llama');
  expect(await family('adapter-over-gemma2')).toBe('gemma2');
  expect(await family('adapter-catalog-base')).toBeNull();
  expect(await family('adapter-unrecorded-base')).toBeNull();
});
