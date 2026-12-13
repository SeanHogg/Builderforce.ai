// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearSiteRun, reportSiteRun, resetSiteRuns, siteRunIsActive, siteRunPhase, useSiteRunPhase } from './siteRunRegistry';

afterEach(() => resetSiteRuns());

describe('siteRunRegistry', () => {
  it('a site nobody reported is idle', () => {
    expect(siteRunPhase('site-a')).toBe('idle');
  });

  it('regression: two sites keep independent run state', () => {
    reportSiteRun('site-a', 'live');
    reportSiteRun('site-b', 'starting');
    expect(siteRunPhase('site-a')).toBe('live');
    expect(siteRunPhase('site-b')).toBe('starting');
    reportSiteRun('site-a', 'idle');
    expect(siteRunPhase('site-a')).toBe('idle');
    expect(siteRunPhase('site-b')).toBe('starting');
  });

  it('clearSiteRun withdraws only that site', () => {
    reportSiteRun('site-a', 'live');
    reportSiteRun('site-b', 'live');
    clearSiteRun('site-a');
    expect(siteRunPhase('site-a')).toBe('idle');
    expect(siteRunPhase('site-b')).toBe('live');
  });

  it('only live and starting count as active', () => {
    expect(siteRunIsActive('live')).toBe(true);
    expect(siteRunIsActive('starting')).toBe(true);
    expect(siteRunIsActive('idle')).toBe(false);
    expect(siteRunIsActive('failed')).toBe(false);
    expect(siteRunIsActive('blocked')).toBe(false);
  });

  it('useSiteRunPhase follows its own site and ignores another site changing', () => {
    const renders = vi.fn();
    const { result } = renderHook(() => { renders(); return useSiteRunPhase('site-a'); });
    expect(result.current).toBe('idle');
    const before = renders.mock.calls.length;
    act(() => reportSiteRun('site-b', 'live'));
    expect(result.current).toBe('idle');
    expect(renders.mock.calls.length).toBe(before);
    act(() => reportSiteRun('site-a', 'live'));
    expect(result.current).toBe('live');
  });
});
