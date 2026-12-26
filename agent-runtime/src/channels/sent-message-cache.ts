const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

/** In-memory record of the message ids the bot sent, per conversation, kept for 24 hours. */
type SentMessageCache<TId extends string | number> = {
  record: (conversationKey: string, messageId: TId) => void;
  has: (conversationKey: string, messageId: TId) => boolean;
  clear: () => void;
};

export function createSentMessageCache<TId extends string | number>(params: {
  /** Expired ids are swept on write once a conversation holds more ids than this. */
  sweepAbove: number;
}): SentMessageCache<TId> {
  const sentAtByConversation = new Map<string, Map<TId, number>>();

  const dropExpired = (sentAt: Map<TId, number>) => {
    const now = Date.now();
    for (const [messageId, timestamp] of sentAt) {
      if (now - timestamp > TTL_MS) {
        sentAt.delete(messageId);
      }
    }
  };

  return {
    record: (conversationKey, messageId) => {
      let sentAt = sentAtByConversation.get(conversationKey);
      if (!sentAt) {
        sentAt = new Map();
        sentAtByConversation.set(conversationKey, sentAt);
      }
      sentAt.set(messageId, Date.now());
      if (sentAt.size > params.sweepAbove) {
        dropExpired(sentAt);
      }
    },
    has: (conversationKey, messageId) => {
      const sentAt = sentAtByConversation.get(conversationKey);
      if (!sentAt) {
        return false;
      }
      dropExpired(sentAt);
      return sentAt.has(messageId);
    },
    clear: () => sentAtByConversation.clear(),
  };
}
