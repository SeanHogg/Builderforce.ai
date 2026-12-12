// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useEffect, useMemo, useRef } from 'react';
import {
  createLocalComposerHost,
  useComposerCommandContributions,
  type BrainPersistenceAdapter,
  type ComposerCommandHostPort,
  type ComposerCommandRegistry,
} from '@seanhogg/builderforce-brain-embedded';
import { writeRefusedMapper } from '@builderforce/composer-commands';
import { reportBackgroundFailure } from '@/lib/reportError';
import { useWebComposerCommandText } from './useWebComposerCommandText';

/** A failure the composer pipeline hit that is not the reply's own (a reply that could not be recorded, a listener that threw). */
const reportComposerFailure = (line: string): void => {
  void reportBackgroundFailure({ title: 'ComposerCommandFailed', message: line, level: 'warning' });
};

/** Where a command's rows are kept: the one thing a surface's chat store must answer. */
export type ComposerRowPersistence = Pick<BrainPersistenceAdapter, 'sendMessages'>;

/**
 * THE web composer's command host: the in-page job pipeline (`createLocalComposerHost`) over a chat store — a command's
 * reply is recorded as the next row of the chat it was typed in, exactly as the editor's host does.
 *
 * The REGISTRY is the surface's (`useSurfaceComposerCommands` computes it once and hands it here and to the menu), and
 * `persistence` is the surface's too: the Brain panel passes the app's, the canvas its own (rows on the board's
 * transcript). It is never read from a `BrainProvider` here — the canvas renders without one. The registry and the executors are read at call time (a page registers or leaves, the language changes),
 * so the host's identity — and the surface's reply subscription — is stable for as long as the persistence is.
 */
export function useWebComposerHost({ registry, persistence }: {
  registry: ComposerCommandRegistry;
  persistence: ComposerRowPersistence;
}): ComposerCommandHostPort {
  const text = useWebComposerCommandText();
  const { executors } = useComposerCommandContributions();
  const live = useRef({ registry, executors });
  live.current = { registry, executors };
  const textRef = useRef(text);
  textRef.current = text;
  // The surface's lifetime, handed to every executor. The command row has no cancel control, so unmounting is the one
  // thing that stops a running command. A remount (StrictMode replays effects) gets a fresh controller.
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    if (lifetime.current.signal.aborted) lifetime.current = new AbortController();
    const mounted = lifetime.current;
    return () => mounted.abort();
  }, []);

  return useMemo(() => createLocalComposerHost({
    signal: () => lifetime.current.signal,
    registry: () => live.current.registry,
    executors: () => live.current.executors,
    // Read per line: the language may change between two commands.
    text: {
      unavailable: (id, reason) => textRef.current.unavailable(id, reason),
      invalid: (id) => textRef.current.invalid(id),
      problem: (problem) => textRef.current.problem(problem),
      failed: (id, message) => textRef.current.failed(id, message),
    },
    // A write the containment check refused at write time is worded in the person's language, not as a bare failure.
    mapError: (error, id) => writeRefusedMapper(textRef.current)(error, id),
    record: (chatId, row) => persistence.sendMessages(chatId, [row]),
    report: reportComposerFailure,
  }), [persistence]);
}
