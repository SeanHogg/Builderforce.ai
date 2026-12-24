import { describe, expect, it } from 'vitest';
import { artifactBaseOf } from './artifactBase';

describe('artifactBaseOf', () => {
  it('a registered artifact wins over an HF repo', () => {
    expect(artifactBaseOf({ baseArtifactId: 'a1', baseHfRepo: 'org/m', baseRevision: 'r', baseFingerprint: 'f' }))
      .toEqual({ artifactId: 'a1', revision: 'r', fingerprint: 'f' });
  });

  it('an HF repo with empty revision / fingerprint defaults', () => {
    expect(artifactBaseOf({ baseHfRepo: ' org/m ', baseRevision: null })).toEqual({ hfRepo: 'org/m', revision: '', fingerprint: '' });
  });

  it('neither ⇒ null (blank strings count as absent)', () => {
    expect(artifactBaseOf({})).toBeNull();
    expect(artifactBaseOf({ baseArtifactId: '  ', baseHfRepo: '' })).toBeNull();
  });
});
