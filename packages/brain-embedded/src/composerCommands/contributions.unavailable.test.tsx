import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import React from 'react';
import { ComposerCommandsProvider, useComposerCommandContributions, useRegisterComposerCommands } from './contributions';
import { ComposerCommandGoneError } from './dispatch';

const wrapper = ({ children }: { children: React.ReactNode }) => <ComposerCommandsProvider>{children}</ComposerCommandsProvider>;

describe('composer command contributions: the reason a command cannot run', () => {
  it('a registrant with nothing to run may contribute only its reasons', () => {
    const { result } = renderHook(() => {
      useRegisterComposerCommands({ executors: {}, unavailable: { 'starter-kit': 'You cannot edit this board' } });
      return useComposerCommandContributions();
    }, { wrapper });
    expect(result.current.executors).toEqual({});
    expect(result.current.unavailable).toEqual({ 'starter-kit': 'You cannot edit this board' });
  });

  it('regression: a changed reason re-registers (the signature covers it), and leaving removes it', () => {
    const { result, rerender } = renderHook(({ reason }: { reason: string | null }) => {
      useRegisterComposerCommands(reason ? { executors: {}, unavailable: { 'starter-kit': reason } } : null);
      return useComposerCommandContributions();
    }, { wrapper, initialProps: { reason: 'first' as string | null } });
    expect(result.current.unavailable['starter-kit']).toBe('first');
    rerender({ reason: 'second' });
    expect(result.current.unavailable['starter-kit']).toBe('second');
    rerender({ reason: null });
    expect(result.current.unavailable).toEqual({});
  });

  it('is empty outside any registrant', () => {
    const { result } = renderHook(() => useComposerCommandContributions(), { wrapper });
    expect(result.current.unavailable).toEqual({});
  });
});

describe('an executor whose owner left', () => {
  it('regression: rejects with a typed error carrying the id, not an English sentence the person would read', async () => {
    // (the old behaviour was `new Error('the "launch" command is no longer available here')`)
    const { result, rerender } = renderHook(({ on }: { on: boolean }) => {
      useRegisterComposerCommands(on ? { executors: { launch: async () => ({ kind: 'text', tone: 'info', lines: ['x'] }) } } : null);
      return useComposerCommandContributions();
    }, { wrapper, initialProps: { on: true } });
    // The registry was built (and the line parsed) while the owner was mounted...
    const executor = result.current.executors.launch!;
    // ...and the owner leaves before the line runs.
    rerender({ on: false });
    const error = await executor({}).then(() => null, (thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(ComposerCommandGoneError);
    expect((error as ComposerCommandGoneError).id).toBe('launch');
  });
});
