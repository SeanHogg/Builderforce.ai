import { describe, expect, it } from 'vitest';
import { localEngineFor } from './catalog.js';
import { tenantCatalogRows, tenantFilePath, tenantModelRef, type TenantArtifactListing } from './tenantCatalog.js';

const gguf: TenantArtifactListing = {
  id: 'a1b2',
  format: 'gguf',
  label: 'Support bot',
  architecture: 'qwen3',
  files: [{ path: 'README.md', bytes: 10 }, { path: 'weights/model.gguf', bytes: 1_000 }],
  params: 4_000_000_000,
  contextTokens: 16_384,
  traceId: 'f'.repeat(32),
};

describe('tenantCatalogRows — the tenant own models as local rows', () => {
  it('maps a GGUF artifact to a bfi row with a tenant source, the loadable file first', () => {
    const [row] = tenantCatalogRows([gguf]);
    expect(row).toMatchObject({
      ref: 'local/bfi/tenant-a1b2',
      format: 'gguf',
      runtime: 'bfi',
      model: 'tenant-a1b2',
      label: 'Support bot',
      family: 'qwen3',
      params: 4_000_000_000,
      bytes: 1_010,
      contextTokens: 16_384,
      tools: true,
      uses: ['chat'],
      recommended: false,
      source: { kind: 'tenant', artifactId: 'a1b2', files: ['weights/model.gguf', 'README.md'], traceId: 'f'.repeat(32) },
    });
    expect(row!.requires.cpu?.minDeviceMemoryBytes).toBeGreaterThanOrEqual(2 * 1024 ** 3);
    expect(localEngineFor(row!)).toBe('bfi');
  });

  it('maps an ONNX artifact to an ONNX-engine row with no CPU floor', () => {
    const [row] = tenantCatalogRows([{ id: 'o1', format: 'onnx', files: [{ path: 'model.onnx', bytes: 5 }, { path: 'model.onnx_data', bytes: 7 }] }]);
    expect(row).toMatchObject({ format: 'onnx', label: 'o1', tools: false, source: { kind: 'tenant', files: ['model.onnx', 'model.onnx_data'] } });
    expect(row!.source).not.toHaveProperty('traceId');
    expect(row!.requires.cpu).toBeUndefined();
    expect(localEngineFor(row!)).toBe('onnx');
  });

  it('drops formats with no local engine, artifacts with no loadable file, and unsafe paths or ids', () => {
    expect(
      tenantCatalogRows([
        { id: 'e1', format: 'evermind', files: [{ path: 'model.evermind', bytes: 1 }] },
        { id: 'l1', format: 'lora-adapter', files: [{ path: 'adapter.safetensors', bytes: 1 }] },
        { id: 'g1', format: 'gguf', files: [{ path: 'notes.txt', bytes: 1 }] },
        { id: 'g2', format: 'gguf', files: [{ path: '../escape.gguf', bytes: 1 }] },
        { id: 'g3', format: 'gguf', files: [{ path: '/abs/model.gguf', bytes: 1 }] },
        { id: '../g4', format: 'gguf', files: [{ path: 'model.gguf', bytes: 1 }] },
      ]),
    ).toEqual([]);
  });

  it('keeps listing order', () => {
    const rows = tenantCatalogRows([{ ...gguf, id: 'b' }, { ...gguf, id: 'a' }]);
    expect(rows.map((r) => r.model)).toEqual(['tenant-b', 'tenant-a']);
  });
});

describe('tenant file route and ref', () => {
  it('encodes each path segment under the artifact files route', () => {
    expect(tenantFilePath('a1b2', 'weights/my model.gguf')).toBe('/api/models/artifacts/a1b2/files/weights/my%20model.gguf');
  });

  it('names the ref a row of that format gets, or none', () => {
    expect(tenantModelRef('a1b2', 'gguf')).toBe('local/bfi/tenant-a1b2');
    expect(tenantModelRef('a1b2', 'evermind')).toBeUndefined();
  });
});
