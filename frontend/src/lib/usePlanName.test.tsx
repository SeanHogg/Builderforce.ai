// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const CATALOG: Record<string, string> = { 'plan.free': 'Free', 'plan.pro': 'Pro', 'plan.teams': 'Teams' };
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => CATALOG[key] ?? key, { has: (key: string) => key in CATALOG }),
}));

const { usePlanName } = await import('./usePlanName');

describe('usePlanName', () => {
  it('names the known tiers from the common catalog', () => {
    const { result } = renderHook(() => usePlanName());
    expect(result.current('free')).toBe('Free');
    expect(result.current('pro')).toBe('Pro');
    expect(result.current('teams')).toBe('Teams');
  });

  it('title-cases a tier the catalog does not know instead of throwing', () => {
    const { result } = renderHook(() => usePlanName());
    expect(result.current('enterprise_plus')).toBe('Enterprise_plus');
  });

  it('returns an empty string when there is no plan', () => {
    const { result } = renderHook(() => usePlanName());
    expect(result.current(undefined)).toBe('');
    expect(result.current(null)).toBe('');
  });
});
