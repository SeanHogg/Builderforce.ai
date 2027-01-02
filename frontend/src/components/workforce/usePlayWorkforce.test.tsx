// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import en from '@/i18n/messages/en.json';
import { publishActiveRun, withdrawActiveRun } from '@/lib/runTarget/activeRun';
import type { RunSession } from '@/lib/runTarget/runTarget';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const playSession = vi.hoisted(() => vi.fn());
vi.mock('@/lib/workspace/workspacePlay', () => ({ playSession }));

import { usePlayWorkforce } from './usePlayWorkforce';

const played = (value: unknown) => ({ played: Promise.resolve(value), started: Promise.resolve(undefined), cancel: () => undefined });

describe('usePlayWorkforce', () => {
  it('regression: every surface presses the one Play, on the run as it is (the preview Agents view and the room desk share it)', async () => {
    playSession.mockReturnValue(played({ status: 'review' }));
    const { result } = renderHook(() => usePlayWorkforce('7'));
    await act(async () => { await result.current.play(); });
    expect(playSession).toHaveBeenCalledWith('7', expect.any(Function), { acceptHeld: true });
    expect(result.current.problem).toBeNull();
  });

  it('says why a team cannot start (no model) and why Play failed', async () => {
    playSession.mockReturnValueOnce(played({ status: 'no-model' }));
    const { result } = renderHook(() => usePlayWorkforce('7'));
    await act(async () => { await result.current.play(); });
    expect(result.current.problem).toBeTruthy();

    playSession.mockReturnValueOnce({ played: Promise.reject(new Error('boom')), started: Promise.resolve(undefined), cancel: () => undefined });
    await act(async () => { await result.current.play(); });
    expect(result.current.problem).toContain('boom');
  });

  it('regression: a card whose own run is not up says so at once, and never plays in a copied card\'s run', async () => {
    playSession.mockClear();
    playSession.mockReturnValue(played({ status: 'review' }));
    const session = { services: () => [], onState: () => () => undefined } as unknown as RunSession;
    publishActiveRun({ projectId: '7', siteId: 'b', session, declined: [], blueprint: null });

    const a = renderHook(() => usePlayWorkforce('7', 'a'));
    await act(async () => { await a.result.current.play(); });
    expect(playSession).not.toHaveBeenCalled();
    expect(a.result.current.problem).toBe((en as unknown as { agentWorkforce: { notRunning: string } }).agentWorkforce.notRunning);

    const b = renderHook(() => usePlayWorkforce('7', 'b'));
    await act(async () => { await b.result.current.play(); });
    expect(playSession).toHaveBeenCalledWith('7', expect.any(Function), { acceptHeld: true, siteId: 'b' });
    expect(b.result.current.problem).toBeNull();
    withdrawActiveRun('7', session);
  });

  it('plays nothing without a project', async () => {
    playSession.mockClear();
    const { result } = renderHook(() => usePlayWorkforce(undefined));
    await act(async () => { await result.current.play(); });
    expect(playSession).not.toHaveBeenCalled();
  });
});
