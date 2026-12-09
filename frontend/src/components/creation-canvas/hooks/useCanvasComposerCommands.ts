// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useCallback, useMemo, useRef, type MutableRefObject } from 'react';
import type { BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { seedCanvasComposer } from '@/lib/brain/canvasComposerSeed';
import { useStateDraftStore } from '@/lib/brain/composerCommands/useStateDraftStore';
import { useSurfaceComposerCommands } from '@/lib/brain/composerCommands/useSurfaceComposerCommands';
import type { AppendTimeline } from '@/lib/canvasTurnPersistence';
import { CANVAS_COMMAND_CHAT_ID, canvasComposerPersistence } from '../canvasComposerPersistence';
import { useLatestRef } from './useLatestRef';

const ensureCanvasChatId = async (): Promise<number> => CANVAS_COMMAND_CHAT_ID;
const noop = (): void => undefined;

/**
 * The Creation Canvas's `/` commands: the SAME shared surface the Brain panel runs (`useSurfaceComposerCommands`), bound to
 * the board — the prompt is the host's React state, a command's rows are written to the session timeline (the board's one
 * transcript), and a line that is not a command goes through the canvas's own model turn (`modelSubmitRef`, set by the
 * composer, which owns the armed verb).
 *
 * The board's transcript is always the one open "chat", so there is nothing to create or re-read.
 */
export function useCanvasComposerCommands({ prompt, setPrompt, appendTimeline, messages }: {
  prompt: string;
  setPrompt: (next: string | ((current: string) => string)) => void;
  appendTimeline: AppendTimeline;
  /** The transcript the conversation draws (`canvasTimelineAsBrainMessages`). */
  messages: readonly BrainMessage[];
}) {
  /** What a line that is not a command does: the composer's own submit (its armed verb, its clarifier), given the line to send. */
  const modelSubmitRef = useRef<(text?: string) => void>(noop);
  const appendRef = useLatestRef(appendTimeline);
  const draftStore = useStateDraftStore(prompt, setPrompt);
  const persistence = useMemo(() => canvasComposerPersistence((...args) => appendRef.current(...args)), [appendRef]);
  // The line is read from the DRAFT STORE (always current, even within one tick), never from the composer's render closure:
  // the `//` escape writes the unescaped line to the box and submits in the same tick, before the composer has re-rendered.
  const submit = useCallback(() => modelSubmitRef.current(draftStore.get()), [draftStore]);
  const seed = useCallback((text: string) => { if (!seedCanvasComposer(text)) setPrompt(text); }, [setPrompt]);
  const commands = useSurfaceComposerCommands({
    draftStore, submit, seed, persistence, ensureChatId: ensureCanvasChatId, reloadMessages: noop, messages,
  });
  return { commands, modelSubmitRef };
}

export type CanvasComposerCommands = ReturnType<typeof useCanvasComposerCommands>['commands'];
export type CanvasModelSubmitRef = MutableRefObject<(text?: string) => void>;
