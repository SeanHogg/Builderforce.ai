import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { heldCommand, type ComposerDraftStore, type ComposerHelpModel, type ComposerReply } from '@seanhogg/builderforce-brain-embedded';

interface Held {
  id: string;
  line: string;
  chatId: number | null;
  notice: ComposerReply;
  queueAfter: (() => void) | undefined;
}

/**
 * A submitted line that waits in the box because what it means is not known yet (`heldCommand`: "Assign CMO" while the agents
 * are being read). Once it is known the line is submitted again as it was, but only if the box of the same chat still holds it.
 */
export function useHeldLine(input: {
  help: ComposerHelpModel | undefined;
  draftStore: ComposerDraftStore;
  activeChatId: number | null;
  /** Where the person is told that it waits. */
  setNotice: Dispatch<SetStateAction<ComposerReply | null>>;
  /** Submit the box again; with `queueAfter`, as the queueing key did. */
  again: (queueAfter: (() => void) | undefined) => void;
}): {
  hold: (line: string, queueAfter?: () => void) => boolean;
  /** It waits no more: its text stays in the box, and is the person's to send. */
  release: () => void;
} {
  const { help } = input;
  const latest = useRef(input);
  latest.current = input;
  const held = useRef<Held | null>(null);

  const release = useCallback((): void => {
    const notice = held.current?.notice;
    held.current = null;
    if (notice) latest.current.setNotice((shown) => (shown === notice ? null : shown));
  }, []);

  useEffect(() => {
    const waiting = held.current;
    if (!waiting) return;
    const entry = help?.entries.find(({ id }) => id === waiting.id);
    if (entry && !entry.availability.ok && entry.availability.settling) return;
    release();
    const { draftStore, activeChatId, again } = latest.current;
    // The command left with its page, or the person moved on: the text stays theirs to send.
    if (!entry || activeChatId !== waiting.chatId || draftStore.get().trim() !== waiting.line) return;
    again(waiting.queueAfter);
  }, [help, release]);

  const hold = useCallback((line: string, queueAfter?: () => void): boolean => {
    release();
    const command = heldCommand(line, latest.current.help);
    if (!command) return false;
    const notice: ComposerReply = { kind: 'text', tone: 'info', lines: [command.reason] };
    held.current = { id: command.id, line, chatId: latest.current.activeChatId, notice, queueAfter };
    latest.current.setNotice(notice);
    return true;
  }, [release]);
  return { hold, release };
}
