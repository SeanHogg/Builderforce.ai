import { normalizeWhatsAppTarget } from "../../../whatsapp/normalize.js";
import { createTargetIdMatcher } from "./target-id-matcher.js";

export function normalizeWhatsAppMessagingTarget(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  return normalizeWhatsAppTarget(trimmed) ?? undefined;
}

export const looksLikeWhatsAppTargetId = createTargetIdMatcher([
  /^whatsapp:/i,
  /@/,
  /^\+?\d{3,}$/,
]);
