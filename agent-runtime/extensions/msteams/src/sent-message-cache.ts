import { createSentMessageCache } from "@seanhogg/builderforce-agents/plugin-sdk";

const sentMessages = createSentMessageCache<string>({ sweepAbove: 200 });

export function recordMSTeamsSentMessage(conversationId: string, messageId: string): void {
  if (!conversationId || !messageId) {
    return;
  }
  sentMessages.record(conversationId, messageId);
}

export function wasMSTeamsMessageSent(conversationId: string, messageId: string): boolean {
  return sentMessages.has(conversationId, messageId);
}

export function clearMSTeamsSentMessageCache(): void {
  sentMessages.clear();
}
