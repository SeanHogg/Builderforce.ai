// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useComposerCommands } from '@seanhogg/builderforce-brain-ui';
import type { BrainMessage, ComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import { useBrainComposerLabels } from '@/components/chat-input/useBrainComposerLabels';
import { useComposerTranslate } from './useWebComposerCommandText';
import { useWebComposerHost, type ComposerRowPersistence } from './useWebComposerHost';
import { useWebComposerRegistry } from './useWebComposerRegistry';

export interface SurfaceComposerCommandsInput {
  draftStore: ComposerDraftStore;
  /** THE surface's turn door (the panel's `handleSend`, the canvas's model turn): what a line that is not a command goes through. */
  submit: () => void;
  /** Put text in the box and focus it (an Actions entry that needs arguments). */
  seed: (text: string) => void;
  /** Where the surface's rows live: the app's chat store for the Brain panel, the board's transcript for the canvas. */
  persistence: ComposerRowPersistence;
  /** The chat a command is recorded in (creating it when this is the empty state). */
  ensureChatId: () => Promise<number | null>;
  /** Re-read the surface's messages (`conv.reloadMessages`). */
  reloadMessages: () => void;
  /** The surface's messages: which command rows already have a reply row after them. */
  messages: readonly BrainMessage[];
  /** The chat the surface has open (a surface that switches chats), so a chat a command created is re-read once opened. */
  activeChatId?: number | null;
}

/**
 * The `/` commands of ANY web surface — the Brain panel and the Creation Canvas call this one hook, so they cannot drift:
 * THE shared composer-command surface (`useComposerCommands`, the same one the editor's chat uses) bound to the web's
 * host and registry. The registry is computed ONCE here and handed to the host and to the menu.
 *
 * A typed command is recorded as the person's message, run in-page, and its reply recorded as the next row of the
 * conversation; neither row is ever model input (`isComposerCommandMessage` keeps them out of what a model reads). The
 * result is read by the composer (the `/` menu, Send) and by the conversation (a command's rows, a reply that could not
 * be recorded) as `composerCommands`.
 */
export function useSurfaceComposerCommands({
  draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, activeChatId,
}: SurfaceComposerCommandsInput) {
  const registry = useWebComposerRegistry();
  const host = useWebComposerHost({ registry, persistence });
  const help = useMemo(() => registry.help(), [registry]);
  const { options: menuLabels } = useBrainComposerLabels();
  const tCommon = useTranslations('common');
  const t = useComposerTranslate();
  const labels = useMemo(() => ({
    running: t('rows.running'),
    interrupted: t('rows.interrupted'),
    noChat: t('rows.noChat'),
    dismiss: tCommon('dismiss'),
  }), [t, tCommon]);

  const surface = useComposerCommands({
    host, help, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, labels, menuLabels,
    ...(activeChatId === undefined ? {} : { activeChatId }),
  });
  // The conversation draws a reply outside the transcript with the same labels the rows use. Memoized on its parts (every
  // callback is stable): a surface that publishes this in a context (the canvas's) must not re-render its readers per render.
  const { submit: submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure } = surface;
  return useMemo(
    () => ({ submit: submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure, labels, menuLabels }),
    [submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure, labels, menuLabels],
  );
}

export type SurfaceComposerCommands = ReturnType<typeof useSurfaceComposerCommands>;
