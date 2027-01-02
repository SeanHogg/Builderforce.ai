/**
 * The composer's `/` commands in the editor chat (PRD 31 §W11): a thin ADAPTER over brain-ui's shared
 * `useComposerCommands` — the SAME hook the web composer uses. This file only supplies what is VS Code's:
 *
 * - the host port: `composer.input` over the bridge, and the host's pushed reply frames;
 * - the `/help` model: `init.composerCommands`, replaced when the host pushes a recomputed one
 *   (a folder or a folder's manifest changed — `COMPOSER_COMMANDS_FRAME`);
 * - the page's own commands beside the host's (`/assign`), through the `PageCommandPort` it is given;
 * - the copy: the editor's label bundle (`makeT` / `promptMenuLabels`).
 */

import { useEffect, useMemo, useState } from 'react';
import type { BrainMessage, BrainPersistenceAdapter, ComposerCommandHostPort, ComposerCommandsInit, ComposerDraftStore, ComposerInputResult } from '@seanhogg/builderforce-brain-embedded';
import { useComposerCommands as useSharedComposerCommands, type ComposerCommandRowLabels } from '@seanhogg/builderforce-brain-ui';
import { COMPOSER_COMMANDS_FRAME, COMPOSER_REPLY_FRAME } from '../../../src/panels/bridgeProtocol';
import type { ComposerCommandsFrame, ComposerReplyFrame } from '../bridge/bridgeTypes';
import { onHostMessage, request, type InitData } from '../bridge/vscodeBridge';
import { makeT, promptMenuLabels } from './chatLabels';
import type { PageCommandPort } from './pageCommandPort';

/** The extension host as a composer command host: requests over the bridge, replies as pushed frames. */
const bridgeHost: ComposerCommandHostPort = {
  input: (req) => request<ComposerInputResult>('composer.input', req),
  onReply: (listener) => onHostMessage<ComposerReplyFrame>(COMPOSER_REPLY_FRAME, listener),
};

export function useComposerCommands({ init, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, activeChatId, pageCommands }: {
  init: InitData;
  pageCommands: PageCommandPort;
  draftStore: ComposerDraftStore;
  /** The turn door's submit (`useChatSend().submit`): sends what the box holds. */
  submit: () => void;
  /** Put text in the box and focus it (an Actions entry that needs arguments). */
  seed: (text: string) => void;
  /** Where the chat's messages live: a command's line is a row there. */
  persistence: BrainPersistenceAdapter;
  /** The chat a command is recorded in (creating it when this is a draft). */
  ensureChatId: () => Promise<number | null>;
  /** Re-read the open chat's messages (after rows were appended, here or by the host). */
  reloadMessages: () => void;
  /** The open chat's messages: which command rows already have a reply row after them. */
  messages: readonly BrainMessage[];
  /** The chat on screen: a line that waits for its command is never run in another one. */
  activeChatId: number | null;
}) {
  // The host recomputes the model when the workspace changes (a folder, a folder's manifest) and
  // pushes it; that replaces the one `init` carried until the next `init` brings its own.
  const [pushed, setPushed] = useState<{ from: InitData; model: ComposerCommandsInit } | null>(null);
  useEffect(() => onHostMessage<ComposerCommandsFrame>(COMPOSER_COMMANDS_FRAME, (frame) => {
    if (frame.composerCommands) setPushed({ from: init, model: frame.composerCommands });
  }), [init]);
  const hostHelp = (pushed?.from === init ? pushed.model : init.composerCommands)?.help;
  const { host, help } = pageCommands.useCommands(bridgeHost, hostHelp, persistence);

  const t = useMemo(() => makeT(init.labels), [init.labels]);
  const menuLabels = useMemo(() => promptMenuLabels(t, init.modelLabels), [t, init.modelLabels]);
  const labels = useMemo<ComposerCommandRowLabels>(() => ({
    running: t('app.commandRunning', 'Running…'),
    interrupted: t('app.commandInterrupted', 'Interrupted — no reply was recorded.'),
    dismiss: t('app.dismiss', 'Dismiss'),
    noChat: t('app.commandNoChat', 'There is no chat to record the command in.'),
  }), [t]);

  const shared = useSharedComposerCommands({
    host, help, activeChatId, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, labels, menuLabels,
  });
  return { ...shared, labels, menuLabels };
}
