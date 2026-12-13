// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ reportBackgroundFailure: report }));

const { useSiteRun } = await import('./useSiteRun');
const { resetSiteRuns, siteRunPhase } = await import('@/lib/workspace/siteRunRegistry');

afterEach(() => { resetSiteRuns(); report.mockClear(); });

describe('useSiteRun', () => {
  it('reports the phase under the site id and withdraws it on unmount', () => {
    const { unmount } = renderHook(() => useSiteRun({ siteId: 'a', phase: 'live', play: vi.fn(), stop: vi.fn(async () => undefined) }));
    expect(siteRunPhase('a')).toBe('live');
    unmount();
    expect(siteRunPhase('a')).toBe('idle');
  });

  it('regression: two sites keep independent run state and each its own Play/Stop', async () => {
    const playA = vi.fn();
    const stopB = vi.fn(async () => undefined);
    const a = renderHook(() => useSiteRun({ siteId: 'a', phase: 'idle', play: playA, stop: vi.fn(async () => undefined) }));
    const b = renderHook(() => useSiteRun({ siteId: 'b', phase: 'live', play: vi.fn(), stop: stopB }));
    expect(siteRunPhase('a')).toBe('idle');
    expect(siteRunPhase('b')).toBe('live');
    act(() => a.result.current.toggle());
    expect(playA).toHaveBeenCalledTimes(1);
    expect(stopB).not.toHaveBeenCalled();
    act(() => b.result.current.toggle());
    expect(stopB).toHaveBeenCalledTimes(1);
  });

  it('Play when idle, failed or blocked; Stop while starting or live', () => {
    const play = vi.fn();
    const stop = vi.fn(async () => undefined);
    for (const phase of ['idle', 'failed', 'blocked'] as const) {
      const { result } = renderHook(() => useSiteRun({ siteId: `p-${phase}`, phase, play, stop }));
      expect(result.current.active).toBe(false);
    }
    for (const phase of ['starting', 'live'] as const) {
      const { result } = renderHook(() => useSiteRun({ siteId: `s-${phase}`, phase, play, stop }));
      expect(result.current.active).toBe(true);
    }
  });

  it('a Stop that fails is reported, not swallowed', async () => {
    const stop = vi.fn(async () => { throw new Error('boom'); });
    const { result } = renderHook(() => useSiteRun({ siteId: 'a', phase: 'live', play: vi.fn(), stop }));
    await act(async () => { result.current.toggle(); await Promise.resolve(); });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ title: 'SiteStopFailed', message: 'boom' }));
  });
});
