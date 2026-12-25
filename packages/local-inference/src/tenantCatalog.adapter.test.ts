import { describe, expect, it } from 'vitest';
import { isTenantAdapterRow, tenantCatalogRows, type TenantArtifactListing } from './tenantCatalog.js';
import { TENANT_ADAPTER_ARCHITECTURE_MISMATCH, TENANT_ADAPTER_BASE_MISSING } from './tenantAdapterBase.js';

/**
 * A LoRA adapter over one of the tenant's GGUF artifacts is a local row on the base's engine
 * (`bfi`): its files are fetched like any row, and the engine loads it over its base row
 * (`source.baseRef`). A refusal is typed: the base is not downloaded, or the architectures differ.
 */
const BASE: TenantArtifactListing = { id: 'base1', format: 'gguf', files: [{ path: 'model.gguf', bytes: 100 }] };
const ADAPTER: TenantArtifactListing = {
  id: 'lora1',
  format: 'lora-adapter',
  baseArtifactId: 'base1',
  files: [
    { path: 'adapter_config.json', bytes: 1 },
    { path: 'adapter_model.safetensors', bytes: 10 },
  ],
};

describe('tenantCatalogRows — LoRA adapters', () => {
  it('regression: an adapter over a listed gguf base is a bfi row that names its base', () => {
    const rows = tenantCatalogRows([BASE, ADAPTER]);
    const adapter = rows.find((r) => r.model === 'tenant-lora1')!;
    expect(adapter.runtime).toBe('bfi');
    expect(adapter.format).toBe('gguf');
    expect(adapter.source).toMatchObject({ kind: 'tenant', artifactId: 'lora1', adapterOf: 'base1' });
    // The weights file first: the store opens files[0].
    expect(adapter.source.kind === 'tenant' && adapter.source.files[0]).toBe('adapter_model.safetensors');
    expect(isTenantAdapterRow(adapter)).toBe(true);
  });

  it('regression: the base row is not an adapter', () => {
    const base = tenantCatalogRows([BASE, ADAPTER]).find((r) => r.model === 'tenant-base1')!;
    expect(isTenantAdapterRow(base)).toBe(false);
  });

  it('an adapter whose base is not listed, or is not gguf, has no row', () => {
    expect(tenantCatalogRows([ADAPTER])).toEqual([]);
    expect(tenantCatalogRows([{ ...BASE, format: 'evermind' }, ADAPTER]).some((r) => r.model === 'tenant-lora1')).toBe(false);
    expect(tenantCatalogRows([{ ...ADAPTER, baseArtifactId: undefined }])).toEqual([]);
  });

  it('an adapter with no safetensors file has no row', () => {
    expect(tenantCatalogRows([BASE, { ...ADAPTER, files: [{ path: 'adapter_config.json', bytes: 1 }] }]).some((r) => r.model === 'tenant-lora1')).toBe(false);
  });

  /** The adapter's row when it lists `paths`, and what was reported about it. */
  const listing = (...paths: string[]) => {
    const lines: string[] = [];
    const files = ['adapter_config.json', ...paths].map((path) => ({ path, bytes: 1 }));
    const row = tenantCatalogRows([BASE, { ...ADAPTER, files }], (line) => lines.push(line)).find((r) => r.model === 'tenant-lora1');
    return { weights: row?.source.kind === 'tenant' ? row.source.files[0] : undefined, lines };
  };

  it('regression: the root weights file wins over a nested one listed before it', () => {
    expect(listing('checkpoint-10/adapter_model.safetensors', 'adapter_model.safetensors')).toEqual({ weights: 'adapter_model.safetensors', lines: [] });
  });

  it('regression: a single nested weights file is the adapter', () => {
    expect(listing('peft/adapter_model.safetensors')).toEqual({ weights: 'peft/adapter_model.safetensors', lines: [] });
  });

  it('regression: two nested weights files and no root one are never guessed between: no row, and the reason is reported', () => {
    const { weights, lines } = listing('checkpoint-10/adapter_model.safetensors', 'checkpoint-20/adapter_model.safetensors');
    expect(weights).toBeUndefined();
    expect(lines).toEqual([expect.stringMatching(/adapter lora1 lists 2 possible weights files \(checkpoint-10\/.*checkpoint-20\/.*no root adapter_model\.safetensors/)]);
  });

  it('regression: the adapter refusals are stable machine codes (the unsupported refusal is retired)', () => {
    expect(TENANT_ADAPTER_BASE_MISSING).toBe('adapter_base_missing');
    expect(TENANT_ADAPTER_ARCHITECTURE_MISMATCH).toBe('adapter_architecture_mismatch');
  });

  it('regression: the adapter row loads over its base: baseRef, the base shape, and base plus adapter bytes', () => {
    const rows = tenantCatalogRows([{ ...BASE, architecture: 'qwen3', contextTokens: 4096 }, { ...ADAPTER, architecture: 'qwen3' }]);
    const base = rows.find((r) => r.model === 'tenant-base1')!;
    const adapter = rows.find((r) => r.model === 'tenant-lora1')!;
    expect(adapter.source).toMatchObject({ baseRef: base.ref, architecture: 'qwen3', baseArchitecture: 'qwen3' });
    expect(adapter.bytes).toBe(base.bytes + 11);
    expect(adapter.contextTokens).toBe(4096);
    expect(adapter.requires.cpu!.minDeviceMemoryBytes).toBe(base.requires.cpu!.minDeviceMemoryBytes + 22);
    // Its ref is its own: the engine residency key never confuses base and base+adapter.
    expect(adapter.ref).not.toBe(base.ref);
  });
});
