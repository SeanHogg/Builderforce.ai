// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const perm = vi.hoisted(() => ({ role: undefined as string | undefined }));

vi.mock('next-intl', () => ({ useTranslations: (namespace: string) => (key: string) => `${namespace}.${key}` }));
vi.mock('@/lib/rbac', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/rbac')>();
  return {
    ...real,
    usePermission: (cap: keyof typeof real.CAPABILITIES) => ({
      allowed: real.hasMinRole(perm.role, real.CAPABILITIES[cap]), role: perm.role, required: real.CAPABILITIES[cap],
    }),
  };
});

const { useDeveloperGate } = await import('./useDeveloperGate');
const { CAPABILITIES } = await import('./rbac');

beforeEach(() => { perm.role = undefined; });

describe('useDeveloperGate', () => {
  it('regression: a viewer or contributor is refused with the shared role sentence as the title', () => {
    for (const role of ['viewer', 'contributor']) {
      perm.role = role;
      const { result } = renderHook(() => useDeveloperGate('repo.sync'));
      expect(result.current).toEqual({ allowed: false, title: 'common.requiresDeveloperRole' });
    }
  });

  it('regression: a developer and every role above it are allowed, with no title', () => {
    for (const role of ['developer', 'manager', 'owner']) {
      perm.role = role;
      const { result } = renderHook(() => useDeveloperGate('agents.ingestKnowledge'));
      expect(result.current).toEqual({ allowed: true, title: undefined });
    }
  });

  it('regression: an unknown role leaves the control enabled (the server answers)', () => {
    const { result } = renderHook(() => useDeveloperGate('repo.enableDeploys'));
    expect(result.current).toEqual({ allowed: true, title: undefined });
  });

  it('the three new capabilities mirror the server gate: Developer', () => {
    expect(CAPABILITIES['repo.sync']).toBe('developer');
    expect(CAPABILITIES['repo.enableDeploys']).toBe('developer');
    expect(CAPABILITIES['agents.ingestKnowledge']).toBe('developer');
  });
});
