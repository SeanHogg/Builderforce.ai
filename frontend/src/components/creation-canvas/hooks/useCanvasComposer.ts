// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useMemo } from 'react';
import { isComposerCommandMessage, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { useUserPromptHistory } from '@seanhogg/builderforce-brain-ui';
import type { AppendTimeline } from '@/lib/canvasTurnPersistence';
import { useCanvasComposerCommands } from './useCanvasComposerCommands';
import { useCanvasComposerCodeCommands, useCanvasComposerStarterKit } from './useCanvasComposerStarterKit';

type StarterKitInput = Parameters<typeof useCanvasComposerStarterKit>[0];

/**
 * THE canvas composer's `/` commands in one call (so `CreationCanvas` grows by one line, not two hooks): the Brain's
 * `/starter-kit` (the board's first app on an empty board, else a write into the app's workspace) and the shared command
 * surface bound to this board's prompt — a command's rows are written to the session timeline.
 *
 * Also owns "has the conversation started": a `/help` alone is the person talking to the HOST, so it does not count — the
 * next-step chips stay offered above an empty box until a real turn exists.
 */
export function useCanvasComposer({ app, createApp, selectApp, showApp, canEdit, prompt, setPrompt, appendTimeline, messages }: StarterKitInput & {
  prompt: string;
  setPrompt: (next: string | ((current: string) => string)) => void;
  appendTimeline: AppendTimeline;
  /** The transcript the conversation draws (`canvasTimelineAsBrainMessages`). */
  messages: readonly BrainMessage[];
}) {
  useCanvasComposerStarterKit({ app, createApp, selectApp, showApp, canEdit });
  useCanvasComposerCodeCommands({ app, canEdit, showApp });
  const { commands, modelSubmitRef } = useCanvasComposerCommands({ prompt, setPrompt, appendTimeline, messages });
  const conversationStarted = useMemo(() => messages.some((message) => !isComposerCommandMessage(message)), [messages]);
  // Up / Down in the prompt recall what the person sent on this board.
  const historyEntries = useUserPromptHistory(messages);
  return useMemo(
    () => ({ composerCommands: { surface: commands, modelSubmitRef }, conversationStarted, historyEntries }),
    [commands, modelSubmitRef, conversationStarted, historyEntries],
  );
}
