import { expect, it } from 'vitest';
import { assertCloudServable } from './tenantModelResolution';

it('accepts default, legacy and cloud models', () => {
  expect(() => assertCloudServable(null)).not.toThrow();
  expect(() => assertCloudServable({ slug: 'legacy' })).not.toThrow();
  expect(() => assertCloudServable({ slug: 'hosted', serving: { kind: 'cloud' } })).not.toThrow();
});

it('rejects device-only weights before cloud fallback', () => {
  const serving = { kind: 'local-only', format: 'gguf', artifactId: 'local' } as const;
  expect(() => assertCloudServable({ slug: 'device', serving })).toThrowError(expect.objectContaining({
    status: 422, fields: { code: 'model_runs_on_device', format: 'gguf', artifactId: 'local' },
  }));
});
