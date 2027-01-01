/**
 * The composer's `/` commands on any surface (PRD 31 §W11): the seam in front of the ONE turn door
 * (`useChatSend().submit`), over a {@link ComposerCommandHostPort} — the VS Code extension host across its
 * bridge, or the web page's in-page host. One experience, one code path.
 *
 * A line that is a command (`/launch`, `/help`, `/manifest init`…) is part of the CHAT: it is
 * recorded as the person's message at once, then the HOST runs it — `host.input` acknowledges, the
 * host records the reply as the next row of the chat and pushes it (`runCommandLine`, `startComposerJob`),
 * however long the command waits on the person. Both rows persist with the chat and are never model
 * input. The same path runs an Actions-menu entry and a reply's follow-up button, so no command runs
 * without the history showing it. The `//` escape and anything else go through the turn door.
 *
 * It also gives the `/` menu its Actions tab from the host's `/help` model.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CommandRuns,
  composerCommandActions,
  runCommandLine,
  spokenCommandLine,
  type BrainMessage,
  type BrainPersistenceAdapter,
  type CommandRow,
  type ComposerCommandHostPort,
  type ComposerDraftStore,
  type ComposerHelpModel,
  type ComposerReply,
  type RefusedRuns,
} from '@seanhogg/builderforce-brain-embedded';
import type { PromptOptionsCommands } from '../promptOptions/ActionsPane';
import type { PromptOptionsLabels } from '../promptOptions/types';
import { useHeldLine } from './useHeldLine';
import { useCommandRowRenderer } from './ComposerCommandRows';
import { composerCommandRowLabels, type ComposerCommandRowLabels } from './labels';

export interface UseComposerCommandsInput {
  host: ComposerCommandHostPort;
  /** The host's `/help` model (the Actions tab). Absent ⇒ no tab. */
  help: ComposerHelpModel | undefined;
  draftStore: ComposerDraftStore;
  /** The turn door's submit (`useChatSend().submit`): sends what the box holds. */
  submit: () => void;
  /** Put text in the box and focus it (an Actions entry that needs arguments). */
  seed: (text: string) => void;
  /** Where the chat's messages live: a command's line is a row there. Only `sendMessages` is used. */
  persistence: Pick<BrainPersistenceAdapter, 'sendMessages'>;
  /** The chat a command is recorded in (creating it when this is a draft). */
  ensureChatId: () => Promise<number | null>;
  /** Re-read the open chat's messages (after rows were appended, here or by the host). */
  reloadMessages: () => void;
  /**
   * The chat the surface has open right now. When a command CREATED its chat (the empty state), the surface switches to
   * it a render later: once it has, the messages are re-read so the line's "Running…" row shows at once instead of
   * waiting for the reply. Absent ⇒ the surface has no switching chat (a board's own transcript).
   */
  activeChatId?: number | null;
  /** The open chat's messages: which command rows already have a reply row after them. */
  messages: readonly BrainMessage[];
  labels?: Partial<ComposerCommandRowLabels>;
  menuLabels?: Partial<PromptOptionsLabels>;
}

export function useComposerCommands({
  host, help, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, activeChatId = null, messages, labels, menuLabels,
}: UseComposerCommandsInput) {
  const runs = useMemo(() => new CommandRuns(), []);
  // Lines the host refused: a retry reuses their row instead of recording another (`runCommandLine`).
  const refused = useMemo<RefusedRuns>(() => new Map(), []);
  // A reply or failure that has no transcript row to live in (the host could not record it, or nothing answered). Normally null.
  const [failure, setFailure] = useState<ComposerReply | null>(null);

  // The ports read the latest props at call time, so a command started in one render settles against the chat it started in.
  const live = useRef({ persistence, ensureChatId, reloadMessages });
  live.current = { persistence, ensureChatId, reloadMessages };
  const noChat = composerCommandRowLabels(labels).noChat;
  const noChatRef = useRef(noChat);
  noChatRef.current = noChat;
  // A chat this surface created for a command and has not switched to yet: re-read once it is open, against THAT chat.
  const awaitingChat = useRef<number | null>(null);
  useEffect(() => {
    if (awaitingChat.current === null || activeChatId !== awaitingChat.current) return;
    awaitingChat.current = null;
    live.current.reloadMessages();
  }, [activeChatId]);

  // The host's reply: it has already written the reply row, so re-read the chat and show the live reply
  // (a launch's full link) in place of the stored one. An unrecorded reply is shown in the notices slot instead.
  useEffect(() => host.onReply((frame) => {
    runs.settle(frame.jobId, frame.reply);
    live.current.reloadMessages();
    if (!frame.recorded) setFailure(frame.reply);
  }), [host, runs]);

  const ask = useCallback((body: { text: string; chatId?: number; jobId?: string }) => host.input(body), [host]);

  const runCommand = useCallback((line: string) => {
    // ONE chat for the whole run: the reply goes where the line went, even if the person switches chats meanwhile.
    const record = async (rows: CommandRow[]): Promise<number> => {
      const id = await live.current.ensureChatId();
      if (id == null) throw new Error(noChatRef.current);
      await live.current.persistence.sendMessages(id, rows);
      live.current.reloadMessages();
      // The reload above ran against the chat the surface had open; a chat created just now is opened a render later.
      awaitingChat.current = id;
      return id;
    };
    return runCommandLine(line, { record, ask, runs, newRunId: () => crypto.randomUUID() }, refused);
  }, [ask, runs, refused]);

  const { hold, release } = useHeldLine({
    help, draftStore, activeChatId, setNotice: setFailure,
    again: (queueAfter) => (queueAfter ? latest.current.queueOr(queueAfter)() : latest.current.submitLine()),
  });
  const actions = composerCommandActions({
    draft: draftStore, submit, seed, runCommand, ask: (line) => ask({ text: line }), showFailure: setFailure,
    spoken: (line) => spokenCommandLine(line, help), hold,
  });
  // The actions close over this render's props; the ones handed out below are stable so memoized rows are not re-rendered.
  const latest = useRef(actions);
  latest.current = actions;
  const submitLine = useCallback(() => latest.current.submitLine(), []);
  const run = useCallback((line: string) => latest.current.run(line), []);
  const queueOr = useCallback((queueAfter: () => void) => latest.current.queueOr(queueAfter), []);

  const commands = useMemo<PromptOptionsCommands | undefined>(() => (help ? {
    help,
    onChoose: (id) => latest.current.choose(help, id),
  } : undefined), [help]);

  const renderMessage = useCommandRowRenderer({
    runs, messages, commands, onRun: run,
    ...(labels ? { labels } : {}),
    ...(menuLabels ? { menuLabels } : {}),
  });
  // Closing the notice that a line waits also ends the wait: nothing is sent later without the person seeing it.
  const dismissFailure = useCallback(() => { release(); setFailure(null); }, [release]);
  return { submit: submitLine, queueOr, run, commands, renderMessage, failure, dismissFailure };
}
