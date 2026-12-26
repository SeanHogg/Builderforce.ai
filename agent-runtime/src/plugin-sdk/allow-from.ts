export function formatAllowFromLowercase(params: {
  allowFrom: Array<string | number>;
  stripPrefixRe?: RegExp;
}): string[] {
  return params.allowFrom
    .map((entry) => String(entry).trim())
    .filter(Boolean)
    .map((entry) => (params.stripPrefixRe ? entry.replace(params.stripPrefixRe, "") : entry))
    .map((entry) => entry.toLowerCase());
}

/**
 * A channel's case-insensitive sender-id allowlist check; `*` allows everyone and an empty list
 * no one. `stripPrefixRe` removes the channel's own prefix (`zalo:`) from the lowercased entries.
 */
export function createSenderIdAllowCheck(
  stripPrefixRe: RegExp,
): (senderId: string, allowFrom: string[]) => boolean {
  return (senderId, allowFrom) => {
    if (allowFrom.includes("*")) {
      return true;
    }
    const normalizedSenderId = senderId.toLowerCase();
    return allowFrom.some(
      (entry) => entry.toLowerCase().replace(stripPrefixRe, "") === normalizedSenderId,
    );
  };
}

type ParsedChatAllowTarget =
  | { kind: "chat_id"; chatId: number }
  | { kind: "chat_guid"; chatGuid: string }
  | { kind: "chat_identifier"; chatIdentifier: string }
  | { kind: "handle"; handle: string };

export type ChatSenderParams = {
  allowFrom: Array<string | number>;
  sender: string;
  chatId?: number | null;
  chatGuid?: string | null;
  chatIdentifier?: string | null;
};

type ChatSenderParsers<TParsed extends ParsedChatAllowTarget> = {
  normalizeSender: (sender: string) => string;
  parseAllowTarget: (entry: string) => TParsed;
};

/** Binds a channel's own handle and allow-entry parsing to the shared sender check. */
export function createChatSenderAllowCheck<TParsed extends ParsedChatAllowTarget>(
  parsers: ChatSenderParsers<TParsed>,
): (params: ChatSenderParams) => boolean {
  return (params) => isAllowedParsedChatSender({ ...params, ...parsers });
}

export function isAllowedParsedChatSender<TParsed extends ParsedChatAllowTarget>(
  params: ChatSenderParams & ChatSenderParsers<TParsed>,
): boolean {
  const allowFrom = params.allowFrom.map((entry) => String(entry).trim());
  if (allowFrom.length === 0) {
    return true;
  }
  if (allowFrom.includes("*")) {
    return true;
  }

  const senderNormalized = params.normalizeSender(params.sender);
  const chatId = params.chatId ?? undefined;
  const chatGuid = params.chatGuid?.trim();
  const chatIdentifier = params.chatIdentifier?.trim();

  for (const entry of allowFrom) {
    if (!entry) {
      continue;
    }
    const parsed = params.parseAllowTarget(entry);
    if (parsed.kind === "chat_id" && chatId !== undefined) {
      if (parsed.chatId === chatId) {
        return true;
      }
    } else if (parsed.kind === "chat_guid" && chatGuid) {
      if (parsed.chatGuid === chatGuid) {
        return true;
      }
    } else if (parsed.kind === "chat_identifier" && chatIdentifier) {
      if (parsed.chatIdentifier === chatIdentifier) {
        return true;
      }
    } else if (parsed.kind === "handle" && senderNormalized) {
      if (parsed.handle === senderNormalized) {
        return true;
      }
    }
  }
  return false;
}
