import { describe, expect, it } from 'vitest';
import { isSafeArtifactId, isSafeArtifactPath, tenantCatalogRows } from './tenantCatalog.js';

/** The tenant listing's guards: ids and paths that name a store folder, and a trace that is a real trace. */
describe('tenant listing guards', () => {
  it('regression: a blank (whitespace-only) path or segment never names a file', () => {
    expect(isSafeArtifactPath('   ')).toBe(false);
    expect(isSafeArtifactPath('dir/ /model.gguf')).toBe(false);
    expect(isSafeArtifactPath('onnx/model.onnx')).toBe(true);
  });

  it('isSafeArtifactId is the one id rule: a UUID or slug, never a path', () => {
    expect(isSafeArtifactId('a1-b_2')).toBe(true);
    expect(isSafeArtifactId('../x')).toBe(false);
    expect(isSafeArtifactId('')).toBe(false);
    expect(isSafeArtifactId(7)).toBe(false);
  });

  it('regression: only a 32-hex listing traceId rides onto the row', () => {
    const files = [{ path: 'model.gguf', bytes: 1 }];
    const [good, bad] = tenantCatalogRows([
      { id: 'a', format: 'gguf', files, traceId: 'f'.repeat(32) },
      { id: 'b', format: 'gguf', files, traceId: 'not-a-trace' },
    ]);
    expect(good!.source).toMatchObject({ traceId: 'f'.repeat(32) });
    expect(bad!.source).not.toHaveProperty('traceId');
  });
});
