// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useLayoutEffect, useMemo, useRef, type SetStateAction } from 'react';
import type { ComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';

/**
 * A {@link ComposerDraftStore} over a prompt the host keeps in React state (the Creation Canvas's `prompt` /
 * `setPrompt`), so the shared composer-command surface — which reads and writes the box through a store — runs on a
 * composer whose text the HOST owns. The store's identity never changes; it reads and writes the host's state.
 *
 * `get()` answers what was last written even before React has re-rendered (a line is read, then cleared, in one tick),
 * and an outside change of `value` is picked up and announced to subscribers.
 */
export function useStateDraftStore(value: string, setValue: (next: SetStateAction<string>) => void): ComposerDraftStore {
  const state = useRef({ text: value, setValue, listeners: new Set<() => void>() });
  useLayoutEffect(() => {
    const current = state.current;
    current.setValue = setValue;
    if (current.text === value) return;
    current.text = value;
    for (const listener of [...current.listeners]) listener();
  }, [value, setValue]);
  return useMemo<ComposerDraftStore>(() => ({
    get: () => state.current.text,
    set(next) {
      const current = state.current;
      const written = typeof next === 'function' ? next(current.text) : next;
      if (written === current.text) return;
      current.text = written;
      current.setValue(written);
      for (const listener of [...current.listeners]) listener();
    },
    subscribe(listener) {
      state.current.listeners.add(listener);
      return () => { state.current.listeners.delete(listener); };
    },
  }), []);
}
