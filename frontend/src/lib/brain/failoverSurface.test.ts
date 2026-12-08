import { describe, expect, it } from 'vitest';
import { diagnosticsModelSurface, webPickFallbackModel } from './failoverSurface';

const surface = { data: [], byo: { models: [] } } as never;
const models = { fundingSurface: surface, codingModels: [] } as never;

describe('webPickFallbackModel', () => {
  it('returns no selector when the policy is none', () => {
    expect(webPickFallbackModel({ mode: 'none', candidates: [], notify: false }, false, models)).toBeUndefined();
  });

  it('auto-select walks the candidates not yet tried', () => {
    const pick = webPickFallbackModel({ mode: 'auto-select', candidates: ['a', 'b'], notify: true }, true, models)!;
    expect(pick([])).toBe('a');
    expect(pick(['a'])).toBe('b');
  });

  it('a strict internal pick keeps no host selector', () => {
    expect(webPickFallbackModel({ mode: 'internal', candidates: [], notify: false }, true, models)).toBeUndefined();
  });

  it('an unpinned internal pick keeps the host selector', () => {
    expect(typeof webPickFallbackModel({ mode: 'internal', candidates: [], notify: false }, false, models)).toBe('function');
  });
});

describe('diagnosticsModelSurface', () => {
  it('reads the cached lists the pickers loaded', () => {
    const out = diagnosticsModelSurface({ fundingSurface: { data: [1], byo: { models: [2] } }, byoProviders: [3], canUsePremiumModels: true } as never);
    expect(out).toEqual({ data: [1], byo: { models: [2], providers: [3] }, canUsePremiumModels: true });
  });
});
