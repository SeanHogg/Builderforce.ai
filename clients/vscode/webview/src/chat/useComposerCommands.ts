/**
 * The composer's `/` commands in the editor chat (PRD 31 §W11): the seam in front of the
 * ONE turn door (`useChatSend().submit`).
 *
 * A line that is a command (`/launch`, `/help`, `/manifest init`…) is part of the CHAT: it is
 * recorded as the person's message at once, then the HOST runs it — `composer.input` acknowledges, the
 * host records the reply as the next row of the chat and pushes a frame (`composerCommandRun.ts`,
 * `composerJobs.ts`), however long the command waits on the person and even if this panel is gone by then.
 * Both rows persist with the chat and are never model input. The same path runs an Actions-menu entry and
 * a reply's follow-up button, so no command runs without the history showing it. The `//` escape and
 * anything else go through the turn door.
 *
 * It also gives the `/` menu its Actions tab: the host's `/help` model (`init.composerCommands`).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BrainMessage, BrainPersistenceAdapter, ComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsCommands } from '@seanhogg/builderforce-brain-ui';
import { COMPOSER_COMMANDS_FRAME, COMPOSER_REPLY_FRAME } from '../../../src/panels/bridgeProtocol';
import type { ComposerCommandsInit, ComposerInputResult, ComposerReply } from '../../../src/composerCommands/reply';
import type { ComposerCommandsFrame, ComposerReplyFrame } from '../bridge/bridgeTypes';
import { onHostMessage, request, type InitData } from '../bridge/vscodeBridge';
import { composerCommandActions } from './composerCommandActions';
import { runCommandLine, type CommandRow, type RefusedRuns } from './composerCommandRun';
import { CommandRuns } from './composerRunStore';
import { useCommandRowRenderer } from './ComposerCommandRows';

export function useComposerCommands({ init, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages }: {
  init: InitData;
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
}) {
  const runs = useMemo(() => new CommandRuns(), []);
  // Lines the host refused: a retry reuses their row instead of recording another (`runCommandLine`).
  const refused = useMemo<RefusedRuns>(() => new Map(), []);
  // A reply or failure that has no transcript row to live in (the host could not record it, or nothing answered). Normally null.
  const [failure, setFailure] = useState<ComposerReply | null>(null);

  // The ports read the latest props at call time, so a command started in one render settles against the chat it started in.
  const live = useRef({ persistence, ensureChatId, reloadMessages });
  live.current = { persistence, ensureChatId, reloadMessages };

  // The host's reply frame: the host has already written the reply row, so re-read the chat and show the live reply
  // (a launch's full link) in place of the stored one. An unrecorded reply is shown in the notices slot instead.
  useEffect(() => onHostMessage<ComposerReplyFrame>(COMPOSER_REPLY_FRAME, (frame) => {
    runs.settle(frame.jobId, frame.reply);
    live.current.reloadMessages();
    if (!frame.recorded) setFailure(frame.reply);
  }), [runs]);

  const ask = useCallback((body: { text: string; chatId?: number; jobId?: string }) => request<ComposerInputResult>('composer.input', body), []);

  const runCommand = useCallback((line: string) => {
    // ONE chat for the whole run: the reply goes where the line went, even if the person switches chats meanwhile.
    const record = async (rows: CommandRow[]): Promise<number> => {
      const id = await live.current.ensureChatId();
      if (id == null) throw new Error('There is no chat to record the command in.');
      await live.current.persistence.sendMessages(id, rows);
      live.current.reloadMessages();
      return id;
    };
    return runCommandLine(line, { record, ask, runs, newRunId: () => crypto.randomUUID() }, refused);
  }, [ask, runs, refused]);

  const actions = composerCommandActions({
    draft: draftStore, submit, seed, runCommand, ask: (line) => ask({ text: line }), showFailure: setFailure,
  });
  // The actions close over this render's props; the ones handed out below are stable so memoized rows are not re-rendered.
  const latest = useRef(actions);
  latest.current = actions;
  const submitLine = useCallback(() => latest.current.submitLine(), []);
  const run = useCallback((line: string) => latest.current.run(line), []);
  const queueOr = useCallback((queueAfter: () => void) => latest.current.queueOr(queueAfter), []);

  // The host recomputes the model when the workspace changes (a folder, a folder's manifest) and
  // pushes it; that replaces the one `init` carried until the next `init` brings its own.
  const [pushed, setPushed] = useState<{ from: InitData; model: ComposerCommandsInit } | null>(null);
  useEffect(() => onHostMessage<ComposerCommandsFrame>(COMPOSER_COMMANDS_FRAME, (frame) => {
    if (frame.composerCommands) setPushed({ from: init, model: frame.composerCommands });
  }), [init]);
  const help = (pushed?.from === init ? pushed.model : init.composerCommands)?.help;
  const commands = useMemo<PromptOptionsCommands | undefined>(() => (help ? {
    help,
    onChoose: (id) => latest.current.choose(help, id),
  } : undefined), [help]);

  const renderMessage = useCommandRowRenderer({ init, runs, messages, commands, onRun: run });
  const dismissFailure = useCallback(() => setFailure(null), []);
  return { submit: submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure };
}
