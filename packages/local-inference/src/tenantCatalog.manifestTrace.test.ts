import { describe, expect, it } from 'vitest';
import type { ArtifactManifest } from '@builderforce/model-artifact';
import { tenantRowsOfManifests } from './tenantCatalog.js';
import { tenantRowTraceId } from './tenantTrace.js';

const TRACE = '0123456789abcdef0123456789abcdef';
const manifest = (extra: Partial<ArtifactManifest> = {}): ArtifactManifest => ({
  id: 'a1',
  tenantId: 1,
  format: 'gguf',
  architecture: 'qwen3',
  files: [{ path: 'model.gguf', sha256: 'f'.repeat(64), bytes: 4, digestAlg: 'sha256' }],
  license: 'apache-2.0',
  provenance: {},
  ...extra,
});

describe('tenantRowsOfManifests — the journey trace', () => {
  it('regression: a row rebuilt from a manifest carries the manifest’s traceId, so its spans reuse it', () => {
    const [row] = tenantRowsOfManifests([manifest({ traceId: TRACE })]);
    expect(row?.source).toMatchObject({ kind: 'tenant', artifactId: 'a1', traceId: TRACE });
    expect(tenantRowTraceId(row, () => 'minted')).toBe(TRACE);
  });

  it('regression: a legacy manifest (no traceId) or a malformed one keeps the minted fallback', () => {
    for (const m of [manifest(), manifest({ traceId: 'not-a-trace' })]) {
      const [row] = tenantRowsOfManifests([m]);
      expect(row?.source.kind === 'tenant' && 'traceId' in row.source).toBe(false);
      expect(tenantRowTraceId(row, () => 'minted')).toBe('minted');
    }
  });
});
