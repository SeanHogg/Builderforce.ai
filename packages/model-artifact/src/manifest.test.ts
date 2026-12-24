import { describe, expect, it } from 'vitest';
import { isTraceId, manifestWithTrace, type ArtifactManifest } from './manifest.js';

const TRACE = '0123456789abcdef0123456789abcdef';
const MANIFEST: ArtifactManifest = {
  id: 'a1',
  tenantId: 1,
  format: 'gguf',
  architecture: 'qwen3',
  files: [{ path: 'model.gguf', sha256: 'f'.repeat(64), bytes: 4, digestAlg: 'sha256' }],
  license: 'apache-2.0',
  provenance: {},
};

describe('isTraceId', () => {
  it('accepts only 32 lowercase hex characters', () => {
    expect(isTraceId(TRACE)).toBe(true);
    for (const bad of [TRACE.toUpperCase(), TRACE.slice(1), `${TRACE}0`, 't'.repeat(32), '', undefined, null, 42]) {
      expect(isTraceId(bad)).toBe(false);
    }
  });
});

describe('manifestWithTrace', () => {
  it('stamps the journey trace onto a manifest that has none', () => {
    expect(manifestWithTrace(MANIFEST, TRACE)).toEqual({ ...MANIFEST, traceId: TRACE });
  });

  it('keeps a manifest’s own trace (an artifact is immutable)', () => {
    const own = { ...MANIFEST, traceId: 'a'.repeat(32) };
    expect(manifestWithTrace(own, TRACE)).toBe(own);
  });

  it('leaves the manifest as it is for no trace, or one that is not a trace id', () => {
    expect(manifestWithTrace(MANIFEST, null)).toBe(MANIFEST);
    expect(manifestWithTrace(MANIFEST, undefined)).toBe(MANIFEST);
    expect(manifestWithTrace(MANIFEST, 'not-a-trace')).toBe(MANIFEST);
  });
});
