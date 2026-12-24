import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_CATALOG, type LocalCatalogModel } from './catalog.js';
import {
  resolveTenantAdapterBase,
  tenantAdapterArchitectureRefusal,
  tenantAdapterSourceOf,
  TENANT_ADAPTER_ARCHITECTURE_MISMATCH,
} from './tenantAdapterBase.js';
import { tenantCatalogRows, type TenantArtifactListing } from './tenantCatalog.js';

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
