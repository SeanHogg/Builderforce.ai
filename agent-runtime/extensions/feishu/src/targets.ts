import { createTargetIdMatcher } from "@seanhogg/builderforce-agents/plugin-sdk";

const CHAT_ID_PREFIX = "oc_";
const OPEN_ID_PREFIX = "ou_";

export function normalizeFeishuTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  const lowered = trimmed.toLowerCase();
  if (lowered.startsWith("chat:")) {
    return trimmed.slice("chat:".length).trim() || null;
  }
  if (lowered.startsWith("user:")) {
    return trimmed.slice("user:".length).trim() || null;
  }
  if (lowered.startsWith("open_id:")) {
    return trimmed.slice("open_id:".length).trim() || null;
  }

  return trimmed;
}

export function resolveReceiveIdType(id: string): "chat_id" | "open_id" | "user_id" {
  const trimmed = id.trim();
  if (trimmed.startsWith(CHAT_ID_PREFIX)) {
    return "chat_id";
  }
  if (trimmed.startsWith(OPEN_ID_PREFIX)) {
    return "open_id";
  }
  return "user_id";
}

export const looksLikeFeishuId = createTargetIdMatcher([
  /^(chat|user|open_id):/i,
  new RegExp(`^(${CHAT_ID_PREFIX}|${OPEN_ID_PREFIX})`),
]);
