import { useCallback } from 'react';
import { useBrainConfig, type ComposerDraftStore, type DraftBinding, type DirectedRecipient } from '@seanhogg/builderforce-brain-embedded';
import type { useBrainChats, useBrainConversation } from '@/lib/brain';
import { useSurfaceComposerCommands } from '@/lib/brain/composerCommands/useSurfaceComposerCommands';
import { useBrainPanelTurns } from './useBrainPanelTurns';

/**
 * The Brain panel's COMPOSER state: the turn door (`useBrainPanelTurns`, the shared `useChatTurns` — the held turns, Send,
 * Stop, the steer verb) with the `/` commands in front of it (`useSurfaceComposerCommands`, the SAME hook the canvas's
 * prompt calls). A line that is a command is run in-page and recorded as a chat row; anything else goes through the
 * panel's `handleSend`. Split out of the panel controller so it stays a composition, not the place these two are wired.
 */
export function useBrainPanelComposer({
  conv, chats, drafts, recipient, chooseRecipient, draftStore, showChatTab, acceptsHandover, focusComposer, ensureChatId,
}: {
  conv: ReturnType<typeof useBrainConversation>;
  chats: ReturnType<typeof useBrainChats>;
  /** The draft's binding to its creation (`useBrainChatStart().drafts`). */
  drafts?: DraftBinding;
  recipient: DirectedRecipient | null;
  chooseRecipient: (to: DirectedRecipient | null) => void;
  draftStore: ComposerDraftStore;
  showChatTab: () => void;
  /** This panel IS the page's chat (docked, no close) — it takes text a neighbour hands it. */
  acceptsHandover: boolean;
  /** Pull focus into the composer after it was seeded. */
  focusComposer: () => void;
  /** The chat a command is recorded in (creating it when this is the empty state). */
  ensureChatId: () => Promise<number | null>;
}) {
  const turns = useBrainPanelTurns({ conv, chats, drafts, recipient, chooseRecipient, draftStore, showChatTab, acceptsHandover });
  const { persistence } = useBrainConfig();
  // An Actions entry that needs arguments puts its syntax in the box and focuses it.
  const seed = useCallback((text: string) => {
    draftStore.set(text);
    focusComposer();
  }, [draftStore, focusComposer]);
  const composerCommands = useSurfaceComposerCommands({
    draftStore,
    submit: turns.handleSend,
    seed,
    persistence,
    ensureChatId,
    reloadMessages: conv.reloadMessages,
    messages: conv.messages,
    activeChatId: chats.activeChatId,
  });
  return {
    queued: turns.queued,
    submitTurn: turns.submitTurn,
    stopTurn: turns.stopTurn,
    handleSend: turns.handleSend,
    handleQueueAfter: turns.handleQueueAfter,
    sendSteers: turns.sendSteers,
    /** The `/` commands: the composer's Send and menu, the conversation's rows. */
    composerCommands,
  };
}
