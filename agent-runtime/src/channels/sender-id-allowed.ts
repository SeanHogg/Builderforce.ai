/** The parts of a channel's normalized allowlist that the sender-ID check reads. */
export type SenderIdAllowlist = {
  entries: string[];
  hasWildcard: boolean;
  hasEntries: boolean;
};

/**
 * Exact sender-ID check against a normalized allowlist.
 * `allowWhenEmpty` has no default: each caller states whether an empty list allows or blocks everyone.
 */
export function isSenderIdAllowed(params: {
  allow: SenderIdAllowlist;
  senderId?: string;
  allowWhenEmpty: boolean;
}): boolean {
  const { allow, senderId, allowWhenEmpty } = params;
  if (!allow.hasEntries) {
    return allowWhenEmpty;
  }
  if (allow.hasWildcard) {
    return true;
  }
  if (!senderId) {
    return false;
  }
  return allow.entries.includes(senderId);
}
