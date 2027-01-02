/**
 * What the composer DOES with the text it holds, beyond a plain send: the `/` commands (answered by the HOST before the
 * turn door, never a model turn), "Send again" on a row, the host intents that seed the box (and may send it), and the
 * queue-after door that also understands a command. Every path ends in the composer's ONE submit (the `/` command check +
 * the turn door), never a second one.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  parseComposerCommandRow,
  type BrainMessage,
  type BrainPersistenceAdapter,
  type ComposerDraftStore,
} from '@seanhogg/builderforce-brain-embedded';
import type { InitData } from '../bridge/vscodeBridge';
import type { PageCommandPort } from './pageCommandPort';
import { useComposerCommands } from './useComposerCommands';
import { useHostIntents } from './useHostIntents';

export function useComposerActions({
  init, draftStore, persistence, t, openChat, reloadChats, inviteAgent, linkTicket, submit, queueAfter, replayMessage, seed, ensureChatId, reloadMessages, messages, activeChatId, pageCommands,
}: {
  init: InitData;
  pageCommands: PageCommandPort;
  draftStore: ComposerDraftStore;
  persistence: BrainPersistenceAdapter;
  t: (key: string, fallback: string) => string;
  /** A host intent switches chat the way a history row does: History closes onto it. */
  openChat: (id: number | null) => void;
  reloadChats: () => void;
  inviteAgent: (chatId: number, agent: { ref: string; kind: string }) => Promise<void>;
  linkTicket: (chatId: number, ticket: { kind: string; ref: string }) => Promise<void>;
  /** The turn door (`useChatSend`): send what the box holds, hold it for after the run, and send one message again. */
  submit: () => void;
  queueAfter: () => void;
  replayMessage: (message: BrainMessage) => void;
  /** Put text in the box and focus it (a starter, an Actions entry that needs arguments). */
  seed: (text: string) => void;
  ensureChatId: () => Promise<number | null>;
  reloadMessages: () => void;
  messages: readonly BrainMessage[];
  activeChatId: number | null;
}) {
  // A seed with `send` bumps this; the effect below submits once the seeded chat + draft have rendered.
  const [seedSendToken, setSeedSendToken] = useState(0);
  const requestSeedSend = useCallback(() => setSeedSendToken((n) => n + 1), []);
  // The chat an agent could not join: told in that chat alone, until dismissed.
  const [notJoinedIn, setNotJoinedIn] = useState<number | null>(null);
  const dismissAgentNotice = useCallback(() => setNotJoinedIn(null), []);
  const agentNotice = notJoinedIn !== null && notJoinedIn === activeChatId
    ? t('app.agentNotJoined', 'The agent could not join this chat, so Brain would answer instead. Check that you are signed in and online, then give it the task again.')
    : '';
  useHostIntents({ persistence, projectId: init.project?.id ?? null, setChatId: openChat, setInput: draftStore.set, reloadChats, inviteAgent, onInviteFailed: setNotJoinedIn, linkTicket, requestSend: requestSeedSend, t });

  const commands = useComposerCommands({ init, draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, activeChatId, pageCommands });
  const sessionAgents = pageCommands.useSessionAgents(init, commands.run);
  const { queueOr } = commands;
  // "Send again" on a command's row runs the command again (its reply row has nothing to send); never a model turn.
  const runCommandAgain = commands.run;
  const replayAny = useCallback((message: BrainMessage) => {
    const row = parseComposerCommandRow(message);
    if (!row) replayMessage(message);
    else if (row.kind === 'input') runCommandAgain(message.content);
  }, [replayMessage, runCommandAgain]);
  // The seed's auto-send goes through the composer's one submit (the `/` command check + the turn door), never a second path.
  const submitSeed = commands.submit;
  useEffect(() => {
    if (seedSendToken > 0) submitSeed();
    // Fires on a new token only: `submitSeed` changes identity every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedSendToken]);
  const queueOrCommand = useMemo(() => queueOr(queueAfter), [queueOr, queueAfter]);

  return { commands, sessionAgents, replayAny, queueOrCommand, agentNotice, dismissAgentNotice };
}
