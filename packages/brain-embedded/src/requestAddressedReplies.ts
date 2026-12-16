/**
 * A turn addressed to participants rather than the Brain: each addressed @agent answers AS itself (a chat-scoped run
 * that posts an assistant turn attributed to it; a group turn fans out to every agent member). A @human just gets the
 * posted turn - they are notified out-of-band. Split out of `useBrainConversation`'s send, which only decides WHEN.
 */

import type { BrainPersistenceAdapter } from './config';
import type { BrainMessage } from './types';
import { directedAgentRecipients, type DirectedGroup, type DirectedRecipient } from './directedMessage';

export async function requestAddressedReplies(opts: {
  persistence: BrainPersistenceAdapter;
  chatId: number;
  addressedTo: DirectedRecipient | DirectedGroup | readonly DirectedRecipient[];
  /** An agent's posted turn, to splice into the transcript. */
  onReply(reply: BrainMessage): void;
  /** A failure worth showing; the caller decides whether the chat is still on screen. */
  onError(message: string): void;
}): Promise<void> {
  const { persistence, chatId, addressedTo, onReply, onError } = opts;
  const agents = directedAgentRecipients(addressedTo);
  if (agents.length === 0) return;
  // Missing requestAgentReply used to skip silently, so the user saw their message and nothing answered.
  if (!persistence.requestAgentReply) {
    onError('This session cannot ask an agent to reply.');
    return;
  }
  for (const agent of agents) {
    try {
      const reply = await persistence.requestAgentReply(chatId, { agentRef: agent.ref, agentName: agent.name });
      if (reply) onReply(reply);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'The agent could not reply.');
    }
  }
}
