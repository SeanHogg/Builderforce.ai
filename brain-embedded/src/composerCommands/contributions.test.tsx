import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React, { useRef } from 'react';
import {
  ComposerCommandsProvider,
  useComposerCommandContributions,
  useRegisterComposerCommands,
  type ComposerCommandContribution,
} from './contributions';
import type { ComposerReply } from './reply';

const wrapper = ({ children }: { children: React.ReactNode }) => <ComposerCommandsProvider>{children}</ComposerCommandsProvider>;
const done = (text: string): ComposerReply => ({ kind: 'text', tone: 'info', lines: [text] });
const contribution = (id: string, text: string, environments?: ComposerCommandContribution['environments']): ComposerCommandContribution => ({
  executors: { [id]: async () => done(text) },
  ...(environments ? { environments } : {}),
});

describe('composer command contributions', () => {
  it('exposes what a mounted registrant contributed', async () => {
    const { result } = renderHook(() => {
      useRegisterComposerCommands(contribution('launch', 'launched', [{ value: 'dev' }]));
      return useComposerCommandContributions();
    }, { wrapper });
    expect(Object.keys(result.current.executors)).toEqual(['launch']);
    expect(result.current.environments).toEqual([{ value: 'dev' }]);
    expect(await result.current.executors.launch!({})).toEqual(done('launched'));
  });

  it('null registers nothing', () => {
    const { result } = renderHook(() => {
      useRegisterComposerCommands(null);
      return useComposerCommandContributions();
    }, { wrapper });
    expect(result.current.executors).toEqual({});
    expect(result.current.environments).toEqual([]);
  });

  it('is a no-op without a provider', () => {
    const { result } = renderHook(() => {
      useRegisterComposerCommands(contribution('launch', 'x'));
      return useComposerCommandContributions();
    });
    expect(result.current.executors).toEqual({});
  });

  it('a later registration of the same id wins, and the old owner unmounting removes only its own', async () => {
    const { result, rerender } = renderHook(({ a, b }: { a: boolean; b: boolean }) => {
      useRegisterComposerCommands(a ? contribution('starter-kit', 'one') : null);
      useRegisterComposerCommands(b ? contribution('starter-kit', 'two') : null);
      return useComposerCommandContributions();
    }, { wrapper, initialProps: { a: true, b: true } });
    expect(await result.current.executors['starter-kit']!({})).toEqual(done('two'));
    // The first owner goes away: the newer registration still owns the id.
    rerender({ a: false, b: true });
    expect(await result.current.executors['starter-kit']!({})).toEqual(done('two'));
    // The newer one goes away: nothing is left.
    rerender({ a: false, b: false });
    expect(result.current.executors['starter-kit']).toBeUndefined();
  });

  it('regression: a registrant that rebuilds its contribution every render does not loop (2026-08-22)', () => {
    let renders = 0;
    renderHook(() => {
      renders += 1;
      // A fresh object and fresh closures each render: what a caller that forgot `useMemo` produces.
      useRegisterComposerCommands({ executors: { launch: async () => done('x') }, environments: [{ value: 'dev' }] });
      return renders;
    }, { wrapper });
    // A subscription to the read value would re-render this registrant on its own registration, forever.
    expect(renders).toBeLessThan(5);
  });

  it('executors run the newest closure, not the one captured at registration', async () => {
    const spy = vi.fn();
    const { result, rerender } = renderHook(({ n }: { n: number }) => {
      const ran = useRef(spy);
      useRegisterComposerCommands({ executors: { launch: async () => { ran.current(n); return done(String(n)); } } });
      return useComposerCommandContributions();
    }, { wrapper, initialProps: { n: 1 } });
    rerender({ n: 2 });
    await act(async () => { await result.current.executors.launch!({}); });
    expect(spy).toHaveBeenCalledWith(2);
  });
});
