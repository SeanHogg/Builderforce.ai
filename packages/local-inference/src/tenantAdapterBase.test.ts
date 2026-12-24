import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_CATALOG, type LocalCatalogModel } from './catalog.js';
import {
  catalogGgufOfHubRepo,
  resolveTenantAdapterBase,
  tenantAdapterArchitectureRefusal,
  tenantAdapterSourceOf,
  TENANT_ADAPTER_ARCHITECTURE_MISMATCH,
} from './tenantAdapterBase.js';
import { readFileSync } from 'node:fs';
import { localRefOfBfiModel, tenantCatalogRows, tenantModelRef, type TenantArtifactListing } from './tenantCatalog.js';

/**
 * An adapter's base, in bfi's order (`store/tenant.rs` `adapter_model`): `adapterOf`, else
 * `base.artifactId` (a tenant GGUF artifact, no fallback), else `base.hfRepo` (a catalog
 * `hf-file` GGUF of that repo or its `-GGUF` twin, case-insensitive), else none.
 */
const gguf = (id: string, architecture?: string): TenantArtifactListing => ({
  id,
  format: 'gguf',
  files: [{ path: 'model.gguf', bytes: 100 }],
  ...(architecture ? { architecture } : {}),
});
const adapter = (extra: Partial<TenantArtifactListing>): TenantArtifactListing => ({
  id: 'lora1',
  format: 'lora-adapter',
  files: [
    { path: 'adapter_model.safetensors', bytes: 10 },
    { path: 'adapter_config.json', bytes: 1 },
  ],
  ...extra,
});
const byId = (...listings: TenantArtifactListing[]) => new Map(listings.map((l) => [l.id, l]));

/** A catalog-shaped hf-file GGUF row for the hub-repo branch. */
const hubRow = (repo: string): LocalCatalogModel => ({
  ref: `local/bfi/${repo.toLowerCase().replace('/', '-')}`,
  format: 'gguf',
  runtime: 'bfi',
  model: repo,
  label: repo,
  family: 'hub',
  params: 1,
  bytes: 1_000,
  contextTokens: 2048,
  tools: true,
  uses: ['chat'],
  recommended: false,
  source: { kind: 'hf-file', repo, file: 'model.gguf' },
  requires: { minBufferBytes: 1 },
});

describe('resolveTenantAdapterBase', () => {
  it('adapterOf wins over base.artifactId', () => {
    const base = resolveTenantAdapterBase(adapter({ adapterOf: 'a', baseArtifactId: 'b' }), byId(gguf('a'), gguf('b')), []);
    expect(base).toMatchObject({ kind: 'tenant', listing: { id: 'a' } });
  });

  it('base.artifactId wins over base.hfRepo', () => {
    const base = resolveTenantAdapterBase(adapter({ baseArtifactId: 'b', baseHfRepo: 'org/Model' }), byId(gguf('b')), [hubRow('org/Model')]);
    expect(base).toMatchObject({ kind: 'tenant', listing: { id: 'b' } });
  });

  it('a named base artifact that is not a tenant gguf is no base: the hub repo is not tried in its place', () => {
    expect(resolveTenantAdapterBase(adapter({ baseArtifactId: 'missing', baseHfRepo: 'org/Model' }), byId(), [hubRow('org/Model')])).toBeNull();
    expect(resolveTenantAdapterBase(adapter({ adapterOf: 'ev' }), byId({ ...gguf('ev'), format: 'evermind' }), [])).toBeNull();
  });

  it('base.hfRepo matches the exact repo, case-insensitively', () => {
    const row = hubRow('Org/Model');
    expect(resolveTenantAdapterBase(adapter({ baseHfRepo: 'org/model' }), byId(), [row])).toEqual({ kind: 'catalog', row });
  });

  it('base.hfRepo matches its -GGUF twin, case-insensitively', () => {
    const row = hubRow('org/Model-gguf');
    expect(resolveTenantAdapterBase(adapter({ baseHfRepo: 'ORG/model' }), byId(), [row])).toEqual({ kind: 'catalog', row });
    expect(resolveTenantAdapterBase(adapter({ baseHfRepo: 'org/Other' }), byId(), [row])).toBeNull();
  });

  it('no base named at all is no base, and the adapter has no row', () => {
    expect(resolveTenantAdapterBase(adapter({}), byId(gguf('a')), [hubRow('org/Model')])).toBeNull();
    expect(tenantCatalogRows([gguf('a'), adapter({})]).some((r) => r.model === 'tenant-lora1')).toBe(false);
  });
});

describe('tenantCatalogRows — adapter over a catalog base', () => {
  const bonsai = LOCAL_MODEL_CATALOG.find((r) => r.runtime === 'bfi' && r.format === 'gguf' && r.source.kind === 'hf-file')!;
  const repo = bonsai.source.kind === 'hf-file' ? bonsai.source.repo.replace(/-gguf$/i, '') : '';

  it('a hub-repo base resolves to the catalog row; adapterOf and baseRef name its ref', () => {
    const row = tenantCatalogRows([adapter({ baseHfRepo: repo.toUpperCase() })])[0]!;
    expect(row.source).toMatchObject({ kind: 'tenant', adapterOf: bonsai.ref, baseRef: bonsai.ref });
    expect(row.kv).toEqual(bonsai.kv);
    expect(row.bytes).toBe(bonsai.bytes + 11);
    expect(tenantAdapterSourceOf(row)).toEqual({ baseRef: bonsai.ref });
  });
});

describe('tenantAdapterArchitectureRefusal', () => {
  it('refuses, typed, only when both architectures are known and differ', () => {
    const [, mismatched] = tenantCatalogRows([gguf('b', 'llama'), adapter({ baseArtifactId: 'b', architecture: 'qwen3' })]);
    expect(tenantAdapterArchitectureRefusal(mismatched!)).toMatch(new RegExp(`^${TENANT_ADAPTER_ARCHITECTURE_MISMATCH}: `));
    const [, same] = tenantCatalogRows([gguf('b', 'Qwen3'), adapter({ baseArtifactId: 'b', architecture: 'qwen3' })]);
    expect(tenantAdapterArchitectureRefusal(same!)).toBeUndefined();
    const [, unknown] = tenantCatalogRows([gguf('b'), adapter({ baseArtifactId: 'b', architecture: 'qwen3' })]);
    expect(tenantAdapterArchitectureRefusal(unknown!)).toBeUndefined();
  });

  it('a row that is not an adapter has no adapter source and no refusal', () => {
    const [base] = tenantCatalogRows([gguf('b', 'llama')]);
    expect(tenantAdapterSourceOf(base!)).toBeUndefined();
    expect(tenantAdapterArchitectureRefusal(base!)).toBeUndefined();
  });
});

/**
 * bfi names an adapter's missing base `tenant/<artifactId>` or by its hub repo id (`manifest.rs` `tenant_model_name`,
 * `store/tenant.rs` `adapter_model`); this host downloads by a `local/…` ref. `localRefOfBfiModel` is the one mapping.
 */
describe('localRefOfBfiModel', () => {
  it("regression: bfi's `tenant/<id>` is that artifact's local GGUF row ref", () => {
    expect(localRefOfBfiModel('tenant/art_base1', [])).toBe('local/bfi/tenant-art_base1');
  });

  it('regression: a hub repo id is the catalog GGUF row pulled from it, or from its -GGUF twin, any case', () => {
    const catalog = [hubRow('Qwen/Qwen3-0.6B-GGUF')];
    expect(localRefOfBfiModel('Qwen/Qwen3-0.6B', catalog)).toBe('local/bfi/qwen-qwen3-0.6b-gguf');
    expect(localRefOfBfiModel('qwen/qwen3-0.6b-gguf', catalog)).toBe('local/bfi/qwen-qwen3-0.6b-gguf');
  });

  it('regression: a hub repo no catalog row pulls has no download here', () => {
    expect(localRefOfBfiModel('Qwen/Qwen3-0.6B', [hubRow('Other/Model')])).toBeUndefined();
  });

  it("a local ref (this host's own refusal) stands as it is", () => {
    expect(localRefOfBfiModel('local/bfi/tenant-b1', [])).toBe('local/bfi/tenant-b1');
  });

  it("regression: bfi's `tenant/<id>` takes its runtime from the format mapping, never a spelled-out runtime", () => {
    expect(localRefOfBfiModel('tenant/art_base1', [])).toBe(tenantModelRef('art_base1', 'gguf'));
  });

  it('regression: the ref grammar depends on no catalog lookup or adapter-base resolution', () => {
    const refSource = readFileSync(new URL('./ref.ts', import.meta.url), 'utf8');
    expect(refSource).not.toMatch(/from '\.\/tenantAdapterBase/);
    expect(refSource).not.toMatch(/from '\.\/catalog/);
  });

  it('an unsafe tenant id, or any other spelling, maps to nothing', () => {
    expect(localRefOfBfiModel('tenant/..', [])).toBeUndefined();
    expect(localRefOfBfiModel('tenant/a b', [])).toBeUndefined();
    expect(localRefOfBfiModel('hf:acme/base', [hubRow('acme/base')])).toBeUndefined();
    expect(localRefOfBfiModel('bare-name', [])).toBeUndefined();
    expect(localRefOfBfiModel('a/b/c', [hubRow('a/b')])).toBeUndefined();
  });
});

describe('catalogGgufOfHubRepo', () => {
  it('takes only a bfi hf-file GGUF row, first in catalog order', () => {
    const onnx: LocalCatalogModel = { ...hubRow('org/Model'), ref: 'local/webllm/x', format: 'onnx', runtime: 'webllm' };
    const first: LocalCatalogModel = { ...hubRow('org/Model'), ref: 'local/bfi/first' };
    const second: LocalCatalogModel = { ...hubRow('org/Model-GGUF'), ref: 'local/bfi/second' };
    expect(catalogGgufOfHubRepo('org/model', [onnx, first, second])?.ref).toBe('local/bfi/first');
    expect(catalogGgufOfHubRepo('', [first])).toBeUndefined();
  });
});
