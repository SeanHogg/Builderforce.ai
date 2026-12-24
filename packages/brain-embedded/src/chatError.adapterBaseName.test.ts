import { describe, expect, it } from 'vitest';
import { adapterBaseName } from './chatError';

describe('adapterBaseName', () => {
  it('names the downloadable ref when there is one', () => {
    expect(adapterBaseName({ model: 'hf:acme/base', label: 'tenant/42' })).toBe('hf:acme/base');
  });
  it('regression: names a base no download can fetch by its label, never an empty name', () => {
    expect(adapterBaseName({ label: 'tenant/42' })).toBe('tenant/42');
  });
  it('is empty only when the verdict names nothing', () => {
    expect(adapterBaseName({})).toBe('');
  });
});
