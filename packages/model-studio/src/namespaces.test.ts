import { describe, expect, it } from 'vitest';
import { MODEL_STUDIO_NAMESPACES } from './namespaces';
import { STUDIO_ERROR_CODES, StudioError, studioErrorKey } from './studioError';

describe('MODEL_STUDIO_NAMESPACES', () => {
  it('regression: ships `common`, the namespace the role sentence (`common.requiresDeveloperRole`) is read from', () => {
    expect(MODEL_STUDIO_NAMESPACES).toContain('common');
  });

  it('every catalog key a Studio error reads lies in a shipped namespace', () => {
    for (const code of STUDIO_ERROR_CODES) {
      const namespace = studioErrorKey(new StudioError(code)).split('.')[0]!;
      expect(MODEL_STUDIO_NAMESPACES).toContain(namespace);
    }
  });
});
