import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARTIFACT_CONTENT_TYPE_FALLBACK, artifactContentType, artifactFileKey, artifactR2Prefix, isTenantEvermindRef, normaliseArtifactPath } from './artifactLayout';

describe('artifactContentType', () => {
  it('keeps a declared type, trimmed, and falls back to octet-stream for none or blank', () => {
    expect(artifactContentType(' application/json ')).toBe('application/json');
    expect(artifactContentType(null)).toBe(ARTIFACT_CONTENT_TYPE_FALLBACK);
    expect(artifactContentType('  ')).toBe('application/octet-stream');
  });
});

describe('artifactLayout', () => {
  it('lays files out under models/<tenant>/<artifact>/', () => {
    expect(artifactR2Prefix(7, 'abc')).toBe('models/7/abc');
    expect(artifactFileKey('models/7/abc', 'model.gguf')).toBe('models/7/abc/model.gguf');
  });

  it('a tenant owns its new prefixes and its legacy published refs, never another tenant', () => {
    expect(isTenantEvermindRef(7, 'models/7/abc')).toBe(true);
    expect(isTenantEvermindRef(7, 'evermind-models/7/u')).toBe(true);
    expect(isTenantEvermindRef(7, 'models/70/abc')).toBe(false);
    expect(isTenantEvermindRef(7, 'models/8/abc')).toBe(false);
  });

  it('normalises a safe path and refuses anything that could leave the prefix', () => {
    // regression (shared-path rule): a path is taken as written — never trimmed. Edge whitespace
    // inside a segment is kept; a path a client would refuse is refused here too.
    expect(normaliseArtifactPath('sub/adapter_config.json')).toBe('sub/adapter_config.json');
    expect(normaliseArtifactPath(' sub/adapter_config.json ')).toBe(' sub/adapter_config.json ');
    for (const bad of ['', '/abs', '../up', 'a/../b', 'a//b', './a', 'a\\b', 'a\u0000b', 'x'.repeat(513)]) {
      expect(normaliseArtifactPath(bad)).toBeNull();
    }
  });

  it('regression: refuses what every client refuses — a drive or stream colon, a blank segment, a trailing slash', () => {
    for (const bad of ['C:/m.gguf', 'm.gguf:stream', 'a/ /b', 'a/\u0085/b', 'a/']) expect(normaliseArtifactPath(bad)).toBeNull();
  });
});

describe('the API path check agrees with the shared golden fixture', () => {
  const golden = JSON.parse(
    readFileSync(new URL('../../../../packages/model-artifact/test-fixtures/manifest-golden.json', import.meta.url), 'utf8'),
  ) as { paths: { valid: string[]; invalid: string[] } };

  it.each(golden.paths.valid)('regression: accepts the golden valid path %j as written', (path) => {
    expect(normaliseArtifactPath(path)).toBe(path);
  });

  it.each(golden.paths.invalid)('regression: refuses the golden invalid path %j', (path) => {
    expect(normaliseArtifactPath(path)).toBeNull();
  });
});
